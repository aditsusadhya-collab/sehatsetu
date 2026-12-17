import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  authenticateRequest,
  checkIdempotency,
  storeIdempotency,
} from '@/lib/auth';
import { detectUrgentSymptoms } from '@/lib/clinical/alerts';
import { submitCheckinSchema } from '@/lib/contracts';
import {
  enqueueAlertNotifyJob,
  processOutboxBatch,
  scheduleAlertEscalationJob,
} from '@/lib/outbox';
import { hasActiveConsent, resolveAuthorizedPatient } from '@/lib/patient-access';
import { checkRateLimit, rateLimitErrorResponse } from '@/lib/rate-limit';
import { apiError, createRequestId, extractClientIp, verifySameOrigin } from '@/lib/security';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import type { Json } from '@/types/database';

const uuidSchema = z.string().uuid();

export async function POST(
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

  const rl = await checkRateLimit('ai', auth.actor.userId);
  if (!rl.allowed) {
    return rateLimitErrorResponse(rl, requestId, 'Too many check-in submissions');
  }

  const { id } = await context.params;
  const checkinId = id === 'new' ? null : id;
  if (checkinId !== null && !uuidSchema.safeParse(checkinId).success) {
    return apiError('VALIDATION_ERROR', 'Invalid check-in id', 400, requestId);
  }

  const routeKey = `/api/v1/checkins/${id}`;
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

  const parsed = submitCheckinSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message ?? 'Invalid check-in answers',
      400,
      requestId
    );
  }

  const admin = createAdminSupabaseClient();
  let patientId = parsed.data.patientId ?? null;
  if (!patientId && auth.actor.role === 'patient') {
    const { data: own } = await admin
      .schema('core')
      .from('patients')
      .select('id')
      .eq('user_id', auth.actor.userId)
      .maybeSingle();
    patientId = own?.id ?? null;
  }

  if (!patientId) {
    return apiError('PATIENT_NOT_FOUND', 'Patient record not found', 404, requestId);
  }

  const access = await resolveAuthorizedPatient(auth.actor, patientId);
  if (!access.ok) {
    return apiError(access.code, access.message, access.status, requestId);
  }

  const urgentMatches = detectUrgentSymptoms(
    parsed.data.symptoms,
    parsed.data.newProblems
  );
  const urgentReason =
    urgentMatches.length > 0
      ? `Urgent check-in symptoms reported: ${urgentMatches.join(', ')}`
      : null;

  const aiSummaryConsented = await hasActiveConsent(patientId, 'ai_checkin_summary');

  const answersJson = {
    medicinesTaken: parsed.data.medicinesTaken,
    symptoms: parsed.data.symptoms,
    newProblems: parsed.data.newProblems,
    alertFollowup: parsed.data.alertFollowup,
  };

  const { data: submitted, error } = await admin
    .schema('clinical')
    .rpc('submit_checkin_and_evaluate', {
      p_checkin_id: checkinId,
      p_patient_id: patientId,
      p_actor_id: auth.actor.userId,
      p_answers_json: answersJson as unknown as Json,
      p_side_effects: parsed.data.sideEffects,
      p_urgent_reason: urgentReason,
      p_enqueue_summary: aiSummaryConsented,
      p_ip: extractClientIp(request),
    });

  if (error || !submitted || submitted.length === 0) {
    return apiError('DB_ERROR', 'Unable to submit check-in', 500, requestId);
  }

  const row = submitted[0]!;
  if (row.alert_id) {
    await scheduleAlertEscalationJob(row.alert_id, patientId, admin).catch(() => undefined);
    await enqueueAlertNotifyJob(row.alert_id, 'created', admin).catch(() => undefined);
  }
  if (row.alert_id || (aiSummaryConsented && process.env.LLM_API_KEY)) {
    await processOutboxBatch(5).catch(() => undefined);
  }

  const callEmergency = urgentMatches.length > 0;
  const responseBody = {
    checkinId: row.checkin_id,
    alertId: row.alert_id,
    status: row.status,
    urgentSymptoms: urgentMatches,
    callEmergency,
    emergencyMessage: callEmergency ? 'Call 108 / 112 now' : null,
  };

  await storeIdempotency(idempotencyKey, routeKey, auth.actor.userId, 200, responseBody);
  return NextResponse.json(responseBody, { status: 200 });
}
