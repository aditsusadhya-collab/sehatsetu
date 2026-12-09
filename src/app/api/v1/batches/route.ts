import { NextResponse } from 'next/server';
import {
  authenticateRequest,
  checkIdempotency,
  hasAllowedRole,
  storeIdempotency,
} from '@/lib/auth';
import { paginationQuerySchema, receiveBatchSchema } from '@/lib/contracts';
import { apiError, createRequestId, extractClientIp, verifySameOrigin } from '@/lib/security';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

async function getScopedPharmacies(villageIds: string[]) {
  if (villageIds.length === 0) return [];
  const admin = createAdminSupabaseClient();
  const { data } = await admin
    .schema('pharmacy')
    .from('pharmacies')
    .select('id, village_id, name')
    .in('village_id', villageIds);
  return data ?? [];
}

export async function GET(request: Request) {
  const requestId = createRequestId();
  const auth = await authenticateRequest();
  if (!auth.ok) {
    return apiError(auth.code, auth.message, auth.status, requestId);
  }
  if (!hasAllowedRole(auth.actor, ['pharmacist'])) {
    return apiError('FORBIDDEN', 'Only verified pharmacists can view inventory batches', 403, requestId);
  }

  const url = new URL(request.url);
  const parsed = paginationQuerySchema.safeParse({
    page: url.searchParams.get('page') ?? 1,
    limit: url.searchParams.get('limit') ?? 50,
  });
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid pagination parameters', 400, requestId);
  }

  const pharmacies = await getScopedPharmacies(auth.actor.villageIds);
  const pharmacyIds = pharmacies.map((p) => p.id);
  if (pharmacyIds.length === 0) {
    return NextResponse.json({ pharmacies: [], items: [], page: parsed.data.page, limit: parsed.data.limit, total: 0 });
  }

  const admin = createAdminSupabaseClient();
  const { page, limit } = parsed.data;
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  const [batchesRes, medsRes] = await Promise.all([
    admin
      .schema('pharmacy')
      .from('batches')
      .select('*', { count: 'exact' })
      .in('pharmacy_id', pharmacyIds)
      .order('expiry_date', { ascending: true })
      .range(from, to),
    admin
      .schema('pharmacy')
      .from('medicines')
      .select('id, generic_name, strength, form, condition_tag, unit_price_inr, market_price_inr'),
  ]);

  if (batchesRes.error) {
    return apiError('DB_ERROR', 'Unable to load batches', 500, requestId);
  }

  const medMap = new Map((medsRes.data ?? []).map((m) => [m.id, m]));
  const phMap = new Map(pharmacies.map((p) => [p.id, p]));

  return NextResponse.json({
    pharmacies: pharmacies.map((p) => ({ id: p.id, villageId: p.village_id, name: p.name })),
    items: (batchesRes.data ?? []).map((b) => {
      const med = medMap.get(b.medicine_id);
      return {
        id: b.id,
        pharmacyId: b.pharmacy_id,
        pharmacyName: phMap.get(b.pharmacy_id)?.name ?? 'Pharmacy',
        medicineId: b.medicine_id,
        genericName: med?.generic_name ?? 'Medicine',
        strength: med?.strength ?? '',
        form: med?.form ?? '',
        conditionTag: med?.condition_tag ?? null,
        unitPriceInr: Number(med?.unit_price_inr ?? 0),
        marketPriceInr: Number(med?.market_price_inr ?? 0),
        batchNo: b.batch_no,
        expiryDate: b.expiry_date,
        quantity: b.quantity,
      };
    }),
    page,
    limit,
    total: batchesRes.count ?? 0,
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
  if (!hasAllowedRole(auth.actor, ['pharmacist'])) {
    return apiError('FORBIDDEN', 'Only verified pharmacists can receive inventory batches', 403, requestId);
  }

  const routeKey = '/api/v1/batches';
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

  const parsed = receiveBatchSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message ?? 'Invalid batch details',
      400,
      requestId
    );
  }

  const pharmacies = await getScopedPharmacies(auth.actor.villageIds);
  if (!pharmacies.some((p) => p.id === parsed.data.pharmacyId)) {
    return apiError('FORBIDDEN_PHARMACY', 'Pharmacy is outside your assigned villages', 403, requestId);
  }

  const admin = createAdminSupabaseClient();
  const { data, error } = await admin.schema('pharmacy').rpc('receive_batch', {
    p_pharmacy_id: parsed.data.pharmacyId,
    p_medicine_id: parsed.data.medicineId,
    p_batch_no: parsed.data.batchNo,
    p_expiry_date: parsed.data.expiryDate,
    p_quantity: parsed.data.quantity,
    p_actor_id: auth.actor.userId,
    p_ip: extractClientIp(request),
  });

  if (error || !data || data.length === 0) {
    return apiError('DB_ERROR', 'Unable to receive batch', 500, requestId);
  }

  const row = data[0]!;
  const responseBody = {
    batchId: row.batch_id,
    pharmacyId: row.pharmacy_id,
    medicineId: row.medicine_id,
    batchNo: row.batch_no,
    expiryDate: row.expiry_date,
    quantity: row.quantity,
  };

  await storeIdempotency(idempotencyKey, routeKey, auth.actor.userId, 201, responseBody);
  return NextResponse.json(responseBody, { status: 201 });
}
