import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  authenticateRequest,
  checkIdempotency,
  hasAllowedRole,
  storeIdempotency,
} from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit';
import { updateDeliveryStatusSchema } from '@/lib/contracts';
import { apiError, createRequestId, extractClientIp, verifySameOrigin } from '@/lib/security';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

const uuidSchema = z.string().uuid();

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = createRequestId();
  if (!verifySameOrigin(request)) {
    return apiError('CSRF_FORBIDDEN', 'Invalid request origin', 403, requestId);
  }

  const auth = await authenticateRequest();
  if (!auth.ok) {
    return apiError(auth.code, auth.message, auth.status, requestId);
  }
  if (!hasAllowedRole(auth.actor, ['pharmacist'])) {
    return apiError('FORBIDDEN', 'Only verified pharmacists can update delivery requests', 403, requestId);
  }

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError('VALIDATION_ERROR', 'Invalid delivery request id', 400, requestId);
  }

  const routeKey = `/api/v1/delivery-requests/${id}`;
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

  const parsed = updateDeliveryStatusSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid delivery status', 400, requestId);
  }

  const admin = createAdminSupabaseClient();
  const { data: existing } = await admin
    .schema('pharmacy')
    .from('delivery_requests')
    .select('id, pharmacy_id')
    .eq('id', id)
    .maybeSingle();

  if (!existing) {
    return apiError('DELIVERY_NOT_FOUND', 'Delivery request not found', 404, requestId);
  }

  const { data: pharmacy } = await admin
    .schema('pharmacy')
    .from('pharmacies')
    .select('village_id')
    .eq('id', existing.pharmacy_id)
    .maybeSingle();

  if (!pharmacy || !auth.actor.villageIds.includes(pharmacy.village_id)) {
    return apiError('FORBIDDEN_PHARMACY', 'Delivery belongs to a pharmacy outside your assignment', 403, requestId);
  }

  const { data: updated, error } = await admin
    .schema('pharmacy')
    .from('delivery_requests')
    .update({ status: parsed.data.status })
    .eq('id', id)
    .select('id, pharmacy_id, prescription_id, status, updated_at')
    .single();

  if (error || !updated) {
    return apiError('DB_ERROR', 'Unable to update delivery request', 500, requestId);
  }

  await writeAuditLog({
    actorId: auth.actor.userId,
    action: `delivery_request.${parsed.data.status}`,
    entity: 'delivery_request',
    entityId: id,
    ip: extractClientIp(request),
  });

  const responseBody = {
    id: updated.id,
    pharmacyId: updated.pharmacy_id,
    prescriptionId: updated.prescription_id,
    status: updated.status,
    updatedAt: updated.updated_at,
  };

  await storeIdempotency(idempotencyKey, routeKey, auth.actor.userId, 200, responseBody);
  return NextResponse.json(responseBody, { status: 200 });
}
