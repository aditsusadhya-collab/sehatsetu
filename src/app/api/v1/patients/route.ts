import { NextResponse } from 'next/server';
import {
  authenticateRequest,
  checkIdempotency,
  hasAllowedRole,
  storeIdempotency,
} from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit';
import { createPatientSchema, paginationQuerySchema } from '@/lib/contracts';
import { apiError, createRequestId, extractClientIp, verifySameOrigin } from '@/lib/security';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

export async function GET(request: Request) {
  const requestId = createRequestId();
  const auth = await authenticateRequest();
  if (!auth.ok) {
    return apiError(auth.code, auth.message, auth.status, requestId);
  }

  const { actor } = auth;
  if (!hasAllowedRole(actor, ['patient', 'health_worker', 'doctor'])) {
    return apiError('FORBIDDEN', 'Role cannot access patient records', 403, requestId);
  }

  const url = new URL(request.url);
  const parsed = paginationQuerySchema.safeParse({
    page: url.searchParams.get('page') ?? 1,
    limit: url.searchParams.get('limit') ?? 20,
  });
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid pagination parameters', 400, requestId);
  }

  const search = url.searchParams.get('search')?.trim() ?? '';
  const { page, limit } = parsed.data;
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  const admin = createAdminSupabaseClient();
  let query = admin
    .schema('core')
    .from('patients')
    .select('id, user_id, village_id, full_name, phone, dob, sex, blood_group, emergency_contact, qr_token_hash, created_at', {
      count: 'exact',
    })
    .order('created_at', { ascending: false });

  if (actor.role === 'patient') {
    query = query.eq('user_id', actor.userId);
  } else {
    if (actor.villageIds.length === 0) {
      return NextResponse.json({ items: [], page, limit, total: 0 });
    }
    query = query.in('village_id', actor.villageIds);
  }

  if (search.length > 0) {
    query = query.ilike('full_name', `%${search}%`);
  }

  const { data, count, error } = await query.range(from, to);
  if (error) {
    return apiError('DB_ERROR', 'Unable to load patients', 500, requestId);
  }

  await writeAuditLog({
    actorId: actor.userId,
    action: 'patient.listed',
    entity: 'patient',
    ip: extractClientIp(request),
  });

  return NextResponse.json({
    items: (data ?? []).map((p) => ({
      id: p.id,
      userId: p.user_id,
      villageId: p.village_id,
      fullName: p.full_name,
      phone: p.phone,
      dob: p.dob,
      sex: p.sex,
      bloodGroup: p.blood_group,
      emergencyContact: p.emergency_contact,
      hasQr: Boolean(p.qr_token_hash),
      createdAt: p.created_at,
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

  const { actor } = auth;
  if (!hasAllowedRole(actor, ['health_worker', 'doctor'])) {
    return apiError('FORBIDDEN', 'Only verified health workers or doctors can register patients here', 403, requestId);
  }

  const routeKey = '/api/v1/patients';
  const idempotencyKey = request.headers.get('idempotency-key');
  const cached = await checkIdempotency(idempotencyKey, routeKey, actor.userId);
  if (cached) {
    return NextResponse.json(cached.responseJson, { status: cached.statusCode });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError('INVALID_JSON', 'Request body must be valid JSON', 400, requestId);
  }

  const parsed = createPatientSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message ?? 'Invalid patient details',
      400,
      requestId
    );
  }

  const input = parsed.data;
  if (!actor.villageIds.includes(input.villageId)) {
    return apiError('FORBIDDEN_VILLAGE', 'You may only register patients in your assigned villages', 403, requestId);
  }

  const admin = createAdminSupabaseClient();
  const { data: created, error } = await admin
    .schema('core')
    .from('patients')
    .insert({
      village_id: input.villageId,
      full_name: input.fullName,
      phone: input.phone ?? null,
      dob: input.dob ?? null,
      sex: input.sex ?? null,
      blood_group: input.bloodGroup ?? null,
      emergency_contact: input.emergencyContact ?? null,
    })
    .select('id, village_id, full_name, phone, dob, sex, blood_group, emergency_contact, created_at')
    .single();

  if (error || !created) {
    return apiError('DB_ERROR', 'Unable to register patient', 500, requestId);
  }

  await writeAuditLog({
    actorId: actor.userId,
    action: 'patient.created',
    entity: 'patient',
    entityId: created.id,
    ip: extractClientIp(request),
  });

  const responseBody = {
    id: created.id,
    villageId: created.village_id,
    fullName: created.full_name,
    phone: created.phone,
    dob: created.dob,
    sex: created.sex,
    bloodGroup: created.blood_group,
    emergencyContact: created.emergency_contact,
    createdAt: created.created_at,
  };

  await storeIdempotency(idempotencyKey, routeKey, actor.userId, 201, responseBody);
  return NextResponse.json(responseBody, { status: 201 });
}
