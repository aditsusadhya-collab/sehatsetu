import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  authenticateRequest,
  checkIdempotency,
  hasAllowedRole,
  storeIdempotency,
} from '@/lib/auth';
import { canTransitionReferral, validateReferralClose } from '@/lib/clinical/referrals';
import { updateReferralStatusSchema } from '@/lib/contracts';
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

  if (!hasAllowedRole(auth.actor, ['patient', 'health_worker', 'doctor'])) {
    return apiError('FORBIDDEN', 'Role cannot update referral status', 403, requestId);
  }

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError('VALIDATION_ERROR', 'Invalid referral id', 400, requestId);
  }

  const routeKey = `/api/v1/referrals/${id}/status`;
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

  const parsed = updateReferralStatusSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message ?? 'Invalid referral status payload',
      400,
      requestId
    );
  }

  const admin = createAdminSupabaseClient();
  const { data: existing } = await admin
    .schema('clinical')
    .from('referrals')
    .select('id, patient_id, status')
    .eq('id', id)
    .is('deleted_at', null)
    .maybeSingle();

  if (!existing) {
    return apiError('REFERRAL_NOT_FOUND', 'Referral not found', 404, requestId);
  }

  const access = await resolveAuthorizedPatient(auth.actor, existing.patient_id);
  if (!access.ok) {
    return apiError(access.code, access.message, access.status, requestId);
  }

  if (
    auth.actor.role === 'patient' &&
    !['booked', 'visited', 'cancelled'].includes(parsed.data.status)
  ) {
    return apiError(
      'FORBIDDEN',
      'Only a health worker or doctor may mark report_received, missed, or closed',
      403,
      requestId
    );
  }

  if (!canTransitionReferral(existing.status, parsed.data.status)) {
    return apiError(
      'INVALID_TRANSITION',
      `Cannot transition referral from ${existing.status} to ${parsed.data.status}`,
      400,
      requestId
    );
  }

  const closeCheck = validateReferralClose(parsed.data.status, parsed.data.outcomeNote);
  if (!closeCheck.ok) {
    return apiError('OUTCOME_NOTE_REQUIRED', closeCheck.message, 400, requestId);
  }

  const { data: updated, error } = await admin
    .schema('clinical')
    .rpc('transition_referral_status', {
      p_referral_id: id,
      p_actor_id: auth.actor.userId,
      p_to_status: parsed.data.status,
      p_note: parsed.data.note ?? null,
      p_outcome_note: parsed.data.outcomeNote ?? null,
      p_ip: extractClientIp(request),
    });

  if (error || !updated || updated.length === 0) {
    return apiError('DB_ERROR', 'Unable to update referral status', 500, requestId);
  }

  const row = updated[0]!;
  const responseBody = {
    referralId: row.referral_id,
    patientId: row.patient_id,
    fromStatus: row.from_status,
    toStatus: row.to_status,
    outcomeNote: row.outcome_note,
  };

  await storeIdempotency(idempotencyKey, routeKey, auth.actor.userId, 200, responseBody);
  return NextResponse.json(responseBody, { status: 200 });
}
