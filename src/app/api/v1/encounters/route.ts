import { NextResponse } from 'next/server';
import {
  authenticateRequest,
  checkIdempotency,
  hasAllowedRole,
  storeIdempotency,
} from '@/lib/auth';
import { createEncounterSchema } from '@/lib/contracts';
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
  if (!hasAllowedRole(auth.actor, ['doctor'])) {
    return apiError('FORBIDDEN', 'Only verified doctors may record encounters', 403, requestId);
  }

  const routeKey = '/api/v1/encounters';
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

  const parsed = createEncounterSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message ?? 'Invalid encounter data',
      400,
      requestId
    );
  }

  const input = parsed.data;
  const access = await resolveAuthorizedPatient(auth.actor, input.patientId);
  if (!access.ok) {
    return apiError(access.code, access.message, access.status, requestId);
  }

  const admin = createAdminSupabaseClient();
  const { data, error } = await admin.schema('clinical').rpc('record_encounter', {
    p_patient_id: input.patientId,
    p_doctor_id: auth.actor.userId,
    p_visit_id: input.visitId ?? null,
    p_appointment_id: input.appointmentId ?? null,
    p_complaints: input.complaints,
    p_diagnosis: input.diagnosis,
    p_notes: input.notes,
    p_follow_up_on: input.followUpOn ?? null,
    p_ip: extractClientIp(request),
  });

  if (error || !data || data.length === 0) {
    return apiError('DB_ERROR', 'Unable to record encounter', 500, requestId);
  }

  const row = data[0]!;
  const responseBody = {
    encounterId: row.encounter_id,
    patientId: row.patient_id,
    doctorId: row.doctor_id,
    visitId: row.visit_id,
    diagnosis: row.diagnosis,
    followUpOn: row.follow_up_on,
    createdAt: row.created_at,
  };

  await storeIdempotency(idempotencyKey, routeKey, auth.actor.userId, 201, responseBody);
  return NextResponse.json(responseBody, { status: 201 });
}
