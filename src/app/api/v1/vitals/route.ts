import { NextResponse } from 'next/server';
import {
  authenticateRequest,
  checkIdempotency,
  storeIdempotency,
} from '@/lib/auth';
import {
  DEFAULT_URGENT_THRESHOLDS,
  evaluateVitalAlert,
  type EffectiveThreshold,
} from '@/lib/clinical/alerts';
import { paginationQuerySchema, recordVitalSchema } from '@/lib/contracts';
import {
  enqueueAlertNotifyJob,
  processOutboxBatch,
  scheduleAlertEscalationJob,
} from '@/lib/outbox';
import { resolveAuthorizedPatient } from '@/lib/patient-access';
import { apiError, createRequestId, extractClientIp, verifySameOrigin } from '@/lib/security';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

export async function GET(request: Request) {
  const requestId = createRequestId();
  const auth = await authenticateRequest();
  if (!auth.ok) {
    return apiError(auth.code, auth.message, auth.status, requestId);
  }

  const url = new URL(request.url);
  const parsedPagination = paginationQuerySchema.safeParse({
    page: url.searchParams.get('page') ?? 1,
    limit: url.searchParams.get('limit') ?? 20,
  });
  if (!parsedPagination.success) {
    return apiError('VALIDATION_ERROR', 'Invalid pagination parameters', 400, requestId);
  }

  const admin = createAdminSupabaseClient();
  let patientId = url.searchParams.get('patientId');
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
    return apiError('PATIENT_NOT_FOUND', 'patientId is required', 400, requestId);
  }

  const access = await resolveAuthorizedPatient(auth.actor, patientId);
  if (!access.ok) {
    return apiError(access.code, access.message, access.status, requestId);
  }

  const { page, limit } = parsedPagination.data;
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  const { data, count, error } = await admin
    .schema('clinical')
    .from('vitals')
    .select('id, type, systolic, diastolic, value, unit, measured_at, created_at', { count: 'exact' })
    .eq('patient_id', patientId)
    .is('deleted_at', null)
    .order('measured_at', { ascending: false })
    .range(from, to);

  if (error) {
    return apiError('DB_ERROR', 'Unable to load vitals', 500, requestId);
  }

  return NextResponse.json({
    items: (data ?? []).map((v) => ({
      id: v.id,
      type: v.type,
      systolic: v.systolic,
      diastolic: v.diastolic,
      value: v.value,
      unit: v.unit,
      measuredAt: v.measured_at,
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

  const routeKey = '/api/v1/vitals';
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

  const parsed = recordVitalSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message ?? 'Invalid vital reading',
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
  const [defaultThRes, customThRes] = await Promise.all([
    admin
      .schema('clinical')
      .from('thresholds')
      .select('type, urgent_low, urgent_high, watch_low, watch_high')
      .is('patient_id', null)
      .is('deleted_at', null),
    admin
      .schema('clinical')
      .from('thresholds')
      .select('type, urgent_low, urgent_high, watch_low, watch_high')
      .eq('patient_id', input.patientId)
      .is('deleted_at', null),
  ]);

  const thresholdMap = new Map<string, EffectiveThreshold>(
    Object.entries(DEFAULT_URGENT_THRESHOLDS)
  );
  for (const row of defaultThRes.data ?? []) {
    thresholdMap.set(row.type, {
      type: row.type,
      urgentLow: row.urgent_low,
      urgentHigh: row.urgent_high,
      watchLow: row.watch_low,
      watchHigh: row.watch_high,
    });
  }
  for (const row of customThRes.data ?? []) {
    thresholdMap.set(row.type, {
      type: row.type,
      urgentLow: row.urgent_low,
      urgentHigh: row.urgent_high,
      watchLow: row.watch_low,
      watchHigh: row.watch_high,
    });
  }

  const evaluation = evaluateVitalAlert(
    {
      type: input.type,
      systolic: input.systolic ?? null,
      diastolic: input.diastolic ?? null,
      value: input.value ?? null,
    },
    thresholdMap
  );

  const { data: recorded, error } = await admin
    .schema('clinical')
    .rpc('record_vital_and_evaluate', {
      p_patient_id: input.patientId,
      p_actor_id: auth.actor.userId,
      p_type: input.type,
      p_systolic: input.systolic ?? null,
      p_diastolic: input.diastolic ?? null,
      p_value: input.value ?? null,
      p_unit: input.unit,
      p_measured_at: input.measuredAt ?? new Date().toISOString(),
      p_alert_severity: evaluation.severity,
      p_alert_reason: evaluation.reason,
      p_ip: extractClientIp(request),
    });

  if (error || !recorded || recorded.length === 0) {
    return apiError('DB_ERROR', 'Unable to record vital reading', 500, requestId);
  }

  const row = recorded[0]!;
  if (row.alert_id && row.alert_severity === 'urgent') {
    await scheduleAlertEscalationJob(row.alert_id, input.patientId, admin).catch(() => undefined);
    await enqueueAlertNotifyJob(row.alert_id, 'created', admin).catch(() => undefined);
    await processOutboxBatch(5).catch(() => undefined);
  }

  const responseBody = {
    vitalId: row.vital_id,
    alertId: row.alert_id,
    severity: row.alert_severity,
    reason: row.alert_reason,
    callEmergency: evaluation.callEmergency,
    emergencyMessage: evaluation.callEmergency ? 'Call 108 / 112 now' : null,
  };

  await storeIdempotency(idempotencyKey, routeKey, auth.actor.userId, 201, responseBody);
  return NextResponse.json(responseBody, { status: 201 });
}
