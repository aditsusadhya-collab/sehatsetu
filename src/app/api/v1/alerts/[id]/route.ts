import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  authenticateRequest,
  checkIdempotency,
  hasAllowedRole,
  storeIdempotency,
} from '@/lib/auth';
import { updateAlertSchema } from '@/lib/contracts';
import { resolveAuthorizedPatient } from '@/lib/patient-access';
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

  if (!hasAllowedRole(auth.actor, ['health_worker', 'doctor'])) {
    return apiError('FORBIDDEN', 'Only health workers or doctors can update alert status', 403, requestId);
  }

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError('VALIDATION_ERROR', 'Invalid alert id', 400, requestId);
  }

  const routeKey = `/api/v1/alerts/${id}`;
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

  const parsed = updateAlertSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message ?? 'Invalid alert update payload',
      400,
      requestId
    );
  }

  const admin = createAdminSupabaseClient();
  const { data: existingAlert } = await admin
    .schema('clinical')
    .from('alerts')
    .select('id, patient_id')
    .eq('id', id)
    .is('deleted_at', null)
    .maybeSingle();

  if (!existingAlert) {
    return apiError('ALERT_NOT_FOUND', 'Alert not found', 404, requestId);
  }

  const access = await resolveAuthorizedPatient(auth.actor, existingAlert.patient_id);
  if (!access.ok) {
    return apiError(access.code, access.message, access.status, requestId);
  }

  const { data: updatedRows, error } = await admin
    .schema('clinical')
    .rpc('update_alert_status', {
      p_alert_id: id,
      p_actor_id: auth.actor.userId,
      p_status: parsed.data.status,
      p_resolution_note: parsed.data.resolutionNote ?? null,
      p_ip: extractClientIp(request),
    });

  if (error || !updatedRows || updatedRows.length === 0) {
    return apiError('DB_ERROR', 'Unable to update alert', 500, requestId);
  }

  const row = updatedRows[0]!;
  const responseBody = {
    alertId: row.alert_id,
    patientId: row.patient_id,
    status: row.status,
    acknowledgedBy: row.acknowledged_by,
    acknowledgedAt: row.acknowledged_at,
    resolutionNote: row.resolution_note,
    resolvedAt: row.resolved_at,
  };

  await storeIdempotency(idempotencyKey, routeKey, auth.actor.userId, 200, responseBody);
  return NextResponse.json(responseBody, { status: 200 });
}
