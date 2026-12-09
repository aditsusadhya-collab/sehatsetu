import { NextResponse } from 'next/server';
import {
  authenticateRequest,
  checkIdempotency,
  hasAllowedRole,
  storeIdempotency,
} from '@/lib/auth';
import { dispenseStockSchema } from '@/lib/contracts';
import { checkRateLimit, rateLimitErrorResponse } from '@/lib/rate-limit';
import { apiError, createRequestId, extractClientIp, verifySameOrigin } from '@/lib/security';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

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
    return apiError('FORBIDDEN', 'Only verified pharmacists can dispense stock', 403, requestId);
  }

  const rl = await checkRateLimit('ai', auth.actor.userId);
  if (!rl.allowed) {
    return rateLimitErrorResponse(rl, requestId, 'Too many dispense requests');
  }

  const routeKey = '/api/v1/dispense';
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

  const parsed = dispenseStockSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message ?? 'Invalid dispense payload',
      400,
      requestId
    );
  }

  const admin = createAdminSupabaseClient();
  const { data: batch } = await admin
    .schema('pharmacy')
    .from('batches')
    .select('id, pharmacy_id')
    .eq('id', parsed.data.batchId)
    .maybeSingle();

  if (!batch) {
    return apiError('BATCH_NOT_FOUND', 'Batch not found', 404, requestId);
  }

  const { data: pharmacy } = await admin
    .schema('pharmacy')
    .from('pharmacies')
    .select('village_id')
    .eq('id', batch.pharmacy_id)
    .maybeSingle();

  if (!pharmacy || !auth.actor.villageIds.includes(pharmacy.village_id)) {
    return apiError('FORBIDDEN_PHARMACY', 'Batch belongs to a pharmacy outside your assignment', 403, requestId);
  }

  const { data: dispensed, error } = await admin.schema('pharmacy').rpc('dispense_stock', {
    p_batch_id: parsed.data.batchId,
    p_quantity: parsed.data.quantity,
    p_ref_id: parsed.data.deliveryRequestId ?? null,
    p_actor_id: auth.actor.userId,
    p_ip: extractClientIp(request),
  });

  if (error || !dispensed || dispensed.length === 0) {
    return apiError(
      'DISPENSE_FAILED',
      error?.message ?? 'Unable to dispense stock (check expiry and quantity)',
      400,
      requestId
    );
  }

  const row = dispensed[0]!;
  const responseBody = {
    batchId: row.batch_id,
    pharmacyId: row.pharmacy_id,
    medicineId: row.medicine_id,
    remainingQuantity: row.remaining_quantity,
  };

  await storeIdempotency(idempotencyKey, routeKey, auth.actor.userId, 200, responseBody);
  return NextResponse.json(responseBody, { status: 200 });
}
