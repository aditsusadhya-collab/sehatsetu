import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  authenticateRequest,
  checkIdempotency,
  storeIdempotency,
} from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit';
import { updateAppointmentSchema } from '@/lib/contracts';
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

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError('VALIDATION_ERROR', 'Invalid appointment id', 400, requestId);
  }

  const routeKey = `/api/v1/appointments/${id}`;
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

  const parsed = updateAppointmentSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid appointment status', 400, requestId);
  }

  const admin = createAdminSupabaseClient();
  const { data: existing } = await admin
    .schema('clinical')
    .from('appointments')
    .select('id, patient_id')
    .eq('id', id)
    .is('deleted_at', null)
    .maybeSingle();

  if (!existing) {
    return apiError('APPOINTMENT_NOT_FOUND', 'Appointment not found', 404, requestId);
  }

  const access = await resolveAuthorizedPatient(auth.actor, existing.patient_id);
  if (!access.ok) {
    return apiError(access.code, access.message, access.status, requestId);
  }

  if (auth.actor.role === 'patient' && parsed.data.status !== 'cancelled') {
    return apiError('FORBIDDEN', 'Patients can only cancel their own appointments', 403, requestId);
  }

  const { data: updated, error } = await admin
    .schema('clinical')
    .from('appointments')
    .update({ status: parsed.data.status })
    .eq('id', id)
    .select('id, patient_id, status, slot')
    .single();

  if (error || !updated) {
    return apiError('DB_ERROR', 'Unable to update appointment', 500, requestId);
  }

  await writeAuditLog({
    actorId: auth.actor.userId,
    action: `appointment.${parsed.data.status}`,
    entity: 'appointment',
    entityId: id,
    ip: extractClientIp(request),
  });

  const responseBody = {
    appointmentId: updated.id,
    patientId: updated.patient_id,
    status: updated.status,
    slot: updated.slot,
  };

  await storeIdempotency(idempotencyKey, routeKey, auth.actor.userId, 200, responseBody);
  return NextResponse.json(responseBody, { status: 200 });
}
