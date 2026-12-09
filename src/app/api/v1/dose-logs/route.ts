import { NextResponse } from 'next/server';
import {
  authenticateRequest,
  checkIdempotency,
  storeIdempotency,
} from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit';
import { doseLogUpdateSchema } from '@/lib/contracts';
import { resolveAuthorizedPatient } from '@/lib/patient-access';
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

  const routeKey = '/api/v1/dose-logs';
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

  const parsed = doseLogUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid dose log payload', 400, requestId);
  }

  const admin = createAdminSupabaseClient();
  const { data: logRow } = await admin
    .schema('clinical')
    .from('dose_logs')
    .select('id, item_id')
    .eq('id', parsed.data.doseLogId)
    .is('deleted_at', null)
    .maybeSingle();

  if (!logRow) {
    return apiError('DOSE_LOG_NOT_FOUND', 'Dose reminder not found', 404, requestId);
  }

  const { data: itemRow } = await admin
    .schema('clinical')
    .from('prescription_items')
    .select('prescription_id')
    .eq('id', logRow.item_id)
    .is('deleted_at', null)
    .maybeSingle();

  const { data: rxRow } = itemRow
    ? await admin
        .schema('clinical')
        .from('prescriptions')
        .select('patient_id')
        .eq('id', itemRow.prescription_id)
        .is('deleted_at', null)
        .maybeSingle()
    : { data: null };

  if (!rxRow) {
    return apiError('PRESCRIPTION_NOT_FOUND', 'Parent prescription not found', 404, requestId);
  }

  const access = await resolveAuthorizedPatient(auth.actor, rxRow.patient_id);
  if (!access.ok) {
    return apiError(access.code, access.message, access.status, requestId);
  }

  const { data: updated, error } = await admin
    .schema('clinical')
    .from('dose_logs')
    .update({ status: parsed.data.status })
    .eq('id', parsed.data.doseLogId)
    .select('id, status, due_at')
    .single();

  if (error || !updated) {
    return apiError('DB_ERROR', 'Unable to update dose log', 500, requestId);
  }

  await writeAuditLog({
    actorId: auth.actor.userId,
    action: `dose_log.${parsed.data.status}`,
    entity: 'dose_log',
    entityId: updated.id,
    ip: extractClientIp(request),
  });

  const responseBody = {
    doseLogId: updated.id,
    status: updated.status,
    dueAt: updated.due_at,
  };

  await storeIdempotency(idempotencyKey, routeKey, auth.actor.userId, 200, responseBody);
  return NextResponse.json(responseBody, { status: 200 });
}
