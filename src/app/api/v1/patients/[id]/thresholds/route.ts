import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  authenticateRequest,
  checkIdempotency,
  hasAllowedRole,
  storeIdempotency,
} from '@/lib/auth';
import { updateThresholdsSchema } from '@/lib/contracts';
import { resolveAuthorizedPatient } from '@/lib/patient-access';
import { apiError, createRequestId, extractClientIp, verifySameOrigin } from '@/lib/security';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

const uuidSchema = z.string().uuid();

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = createRequestId();
  const auth = await authenticateRequest();
  if (!auth.ok) {
    return apiError(auth.code, auth.message, auth.status, requestId);
  }

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError('VALIDATION_ERROR', 'Invalid patient id', 400, requestId);
  }

  const access = await resolveAuthorizedPatient(auth.actor, id);
  if (!access.ok) {
    return apiError(access.code, access.message, access.status, requestId);
  }

  const admin = createAdminSupabaseClient();
  const [defaultsRes, customRes] = await Promise.all([
    admin
      .schema('clinical')
      .from('thresholds')
      .select('*')
      .is('patient_id', null)
      .is('deleted_at', null),
    admin
      .schema('clinical')
      .from('thresholds')
      .select('*')
      .eq('patient_id', id)
      .is('deleted_at', null),
  ]);

  const byType = new Map<string, Record<string, unknown>>();
  for (const d of defaultsRes.data ?? []) {
    byType.set(d.type, {
      type: d.type,
      urgentLow: d.urgent_low,
      urgentHigh: d.urgent_high,
      watchLow: d.watch_low,
      watchHigh: d.watch_high,
      isCustom: false,
    });
  }
  for (const c of customRes.data ?? []) {
    byType.set(c.type, {
      type: c.type,
      urgentLow: c.urgent_low,
      urgentHigh: c.urgent_high,
      watchLow: c.watch_low,
      watchHigh: c.watch_high,
      isCustom: true,
    });
  }

  return NextResponse.json({
    patientId: id,
    items: [...byType.values()],
  });
}

export async function PUT(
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
  if (!hasAllowedRole(auth.actor, ['doctor'])) {
    return apiError('FORBIDDEN', 'Only verified doctors may edit patient thresholds', 403, requestId);
  }

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError('VALIDATION_ERROR', 'Invalid patient id', 400, requestId);
  }

  const access = await resolveAuthorizedPatient(auth.actor, id);
  if (!access.ok) {
    return apiError(access.code, access.message, access.status, requestId);
  }

  const routeKey = `/api/v1/patients/${id}/thresholds`;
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

  const parsed = updateThresholdsSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message ?? 'Invalid threshold values',
      400,
      requestId
    );
  }

  const admin = createAdminSupabaseClient();
  const ip = extractClientIp(request);
  const updatedItems = [];

  for (const th of parsed.data.thresholds) {
    const { data, error } = await admin.schema('clinical').rpc('upsert_patient_threshold', {
      p_patient_id: id,
      p_doctor_id: auth.actor.userId,
      p_type: th.type,
      p_urgent_low: th.urgentLow,
      p_urgent_high: th.urgentHigh,
      p_watch_low: th.watchLow,
      p_watch_high: th.watchHigh,
      p_ip: ip,
    });
    if (error || !data || data.length === 0) {
      return apiError('DB_ERROR', 'Unable to save patient thresholds', 500, requestId);
    }
    const r = data[0]!;
    updatedItems.push({
      id: r.id,
      type: r.type,
      urgentLow: r.urgent_low,
      urgentHigh: r.urgent_high,
      watchLow: r.watch_low,
      watchHigh: r.watch_high,
      isCustom: true,
    });
  }

  const responseBody = { patientId: id, items: updatedItems };
  await storeIdempotency(idempotencyKey, routeKey, auth.actor.userId, 200, responseBody);
  return NextResponse.json(responseBody, { status: 200 });
}
