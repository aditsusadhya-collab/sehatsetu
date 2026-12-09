import { NextResponse } from 'next/server';
import {
  authenticateRequest,
  checkIdempotency,
  hasAllowedRole,
  storeIdempotency,
} from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit';
import { createDeliveryRequestSchema, paginationQuerySchema } from '@/lib/contracts';
import { apiError, createRequestId, extractClientIp, verifySameOrigin } from '@/lib/security';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

export async function GET(request: Request) {
  const requestId = createRequestId();
  const auth = await authenticateRequest();
  if (!auth.ok) {
    return apiError(auth.code, auth.message, auth.status, requestId);
  }
  if (!hasAllowedRole(auth.actor, ['patient', 'pharmacist'])) {
    return apiError('FORBIDDEN', 'Role cannot view delivery requests', 403, requestId);
  }

  const url = new URL(request.url);
  const parsed = paginationQuerySchema.safeParse({
    page: url.searchParams.get('page') ?? 1,
    limit: url.searchParams.get('limit') ?? 30,
  });
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid pagination parameters', 400, requestId);
  }

  const admin = createAdminSupabaseClient();
  const { page, limit } = parsed.data;
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  if (auth.actor.role === 'patient') {
    const { data: ownPatient } = await admin
      .schema('core')
      .from('patients')
      .select('id')
      .eq('user_id', auth.actor.userId)
      .maybeSingle();

    if (!ownPatient) {
      return NextResponse.json({ items: [], page, limit, total: 0 });
    }

    const { data, count, error } = await admin
      .schema('pharmacy')
      .from('delivery_requests')
      .select('id, pharmacy_id, prescription_id, status, created_at', { count: 'exact' })
      .eq('patient_id', ownPatient.id)
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) {
      return apiError('DB_ERROR', 'Unable to load delivery requests', 500, requestId);
    }

    return NextResponse.json({
      items: (data ?? []).map((d) => ({
        id: d.id,
        pharmacyId: d.pharmacy_id,
        prescriptionId: d.prescription_id,
        status: d.status,
        createdAt: d.created_at,
      })),
      page,
      limit,
      total: count ?? 0,
    });
  }

  // Pharmacist view: scoped to assigned-village pharmacies, NO clinical details exposed
  if (auth.actor.villageIds.length === 0) {
    return NextResponse.json({ items: [], page, limit, total: 0 });
  }

  const { data: pharmacies } = await admin
    .schema('pharmacy')
    .from('pharmacies')
    .select('id, name')
    .in('village_id', auth.actor.villageIds);

  const pharmacyIds = (pharmacies ?? []).map((p) => p.id);
  if (pharmacyIds.length === 0) {
    return NextResponse.json({ items: [], page, limit, total: 0 });
  }

  const { data, count, error } = await admin
    .schema('pharmacy')
    .from('delivery_requests')
    .select('id, patient_id, pharmacy_id, prescription_id, status, created_at', { count: 'exact' })
    .in('pharmacy_id', pharmacyIds)
    .order('created_at', { ascending: false })
    .range(from, to);

  if (error) {
    return apiError('DB_ERROR', 'Unable to load delivery requests', 500, requestId);
  }

  const phMap = new Map((pharmacies ?? []).map((p) => [p.id, p.name]));

  return NextResponse.json({
    items: (data ?? []).map((d) => ({
      id: d.id,
      patientCode: `PT-${d.patient_id.slice(0, 8)}`,
      pharmacyId: d.pharmacy_id,
      pharmacyName: phMap.get(d.pharmacy_id) ?? 'Pharmacy',
      prescriptionId: d.prescription_id,
      status: d.status,
      createdAt: d.created_at,
    })),
    page,
    limit,
    total: count ?? 0,
  });
}

export async function POST(request: Request) {
  const requestId = createRequestId();
  if (!verifySameOrigin(request)) {
    return apiError('CSRF_FORBIDDEN', 'Invalid request origin', 403, requestId);
  }

  const auth = await authenticateRequest();
  if (!auth.ok) {
    return apiError(auth.code, auth.message, auth.status, requestId);
  }
  if (!hasAllowedRole(auth.actor, ['patient'])) {
    return apiError('FORBIDDEN', 'Only patients may create medicine delivery requests', 403, requestId);
  }

  const routeKey = '/api/v1/delivery-requests';
  const idempotencyKey = request.headers.get('idempotency-key');
  const cached = await checkIdempotency(idempotencyKey, routeKey, auth.actor.userId);
  if (cached) {
    return NextResponse.json(cached.responseJson, { status: cached.statusCode });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError('INVALID_JSON', 'Request body must be valid JSON', 400, requestId);
  }

  const parsed = createDeliveryRequestSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid delivery request payload', 400, requestId);
  }

  const admin = createAdminSupabaseClient();
  const { data: ownPatient } = await admin
    .schema('core')
    .from('patients')
    .select('id, village_id')
    .eq('user_id', auth.actor.userId)
    .maybeSingle();

  if (!ownPatient) {
    return apiError('PATIENT_NOT_FOUND', 'Patient record not found', 404, requestId);
  }

  const { data: rx } = await admin
    .schema('clinical')
    .from('prescriptions')
    .select('id, patient_id')
    .eq('id', parsed.data.prescriptionId)
    .is('deleted_at', null)
    .maybeSingle();

  if (!rx || rx.patient_id !== ownPatient.id) {
    return apiError('PRESCRIPTION_NOT_FOUND', 'Prescription not found for your account', 404, requestId);
  }

  let pharmacyId = parsed.data.pharmacyId ?? null;
  if (!pharmacyId) {
    const { data: villagePh } = await admin
      .schema('pharmacy')
      .from('pharmacies')
      .select('id')
      .eq('village_id', ownPatient.village_id)
      .limit(1)
      .maybeSingle();
    pharmacyId = villagePh?.id ?? null;
  }

  if (!pharmacyId) {
    return apiError('PHARMACY_NOT_FOUND', 'No pharmacy configured for your village', 404, requestId);
  }

  const { data: created, error } = await admin
    .schema('pharmacy')
    .from('delivery_requests')
    .insert({
      patient_id: ownPatient.id,
      pharmacy_id: pharmacyId,
      prescription_id: rx.id,
      status: 'requested',
    })
    .select('id, pharmacy_id, prescription_id, status, created_at')
    .single();

  if (error || !created) {
    return apiError('DB_ERROR', 'Unable to create delivery request', 500, requestId);
  }

  await writeAuditLog({
    actorId: auth.actor.userId,
    action: 'delivery_request.created',
    entity: 'delivery_request',
    entityId: created.id,
    ip: extractClientIp(request),
  });

  const responseBody = {
    id: created.id,
    pharmacyId: created.pharmacy_id,
    prescriptionId: created.prescription_id,
    status: created.status,
    createdAt: created.created_at,
  };

  await storeIdempotency(idempotencyKey, routeKey, auth.actor.userId, 201, responseBody);
  return NextResponse.json(responseBody, { status: 201 });
}
