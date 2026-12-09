import { NextResponse } from 'next/server';
import {
  authenticateRequest,
  checkIdempotency,
  hasAllowedRole,
  storeIdempotency,
} from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit';
import { isReferralOverdue } from '@/lib/clinical/referrals';
import { createReferralSchema, paginationQuerySchema } from '@/lib/contracts';
import { resolveAuthorizedPatient } from '@/lib/patient-access';
import { apiError, createRequestId, extractClientIp, verifySameOrigin } from '@/lib/security';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

export async function GET(request: Request) {
  const requestId = createRequestId();
  const auth = await authenticateRequest();
  if (!auth.ok) {
    return apiError(auth.code, auth.message, auth.status, requestId);
  }
  if (!hasAllowedRole(auth.actor, ['patient', 'health_worker', 'doctor'])) {
    return apiError('FORBIDDEN', 'Role cannot access referrals', 403, requestId);
  }

  const url = new URL(request.url);
  const parsed = paginationQuerySchema.safeParse({
    page: url.searchParams.get('page') ?? 1,
    limit: url.searchParams.get('limit') ?? 30,
  });
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid pagination parameters', 400, requestId);
  }

  const admin = createAdminSupabaseClient();
  let patientRows: Array<{ id: string; full_name: string | null; village_id: string }> = [];

  if (auth.actor.role === 'patient') {
    const { data } = await admin
      .schema('core')
      .from('patients')
      .select('id, full_name, village_id')
      .eq('user_id', auth.actor.userId);
    patientRows = data ?? [];
  } else if (auth.actor.villageIds.length > 0) {
    const { data } = await admin
      .schema('core')
      .from('patients')
      .select('id, full_name, village_id')
      .in('village_id', auth.actor.villageIds);
    patientRows = data ?? [];
  }

  const requestedPatientId = url.searchParams.get('patientId');
  if (requestedPatientId) {
    patientRows = patientRows.filter((p) => p.id === requestedPatientId);
  }

  const patientIds = patientRows.map((p) => p.id);
  if (patientIds.length === 0) {
    return NextResponse.json({ items: [], page: parsed.data.page, limit: parsed.data.limit, total: 0 });
  }

  const patientMap = new Map(patientRows.map((p) => [p.id, p]));
  const { data: referrals, error } = await admin
    .schema('clinical')
    .from('referrals')
    .select('*')
    .in('patient_id', patientIds)
    .is('deleted_at', null)
    .order('due_by', { ascending: true });

  if (error) {
    return apiError('DB_ERROR', 'Unable to load referrals', 500, requestId);
  }

  const refIds = (referrals ?? []).map((r) => r.id);
  const { data: events } = refIds.length
    ? await admin
        .schema('clinical')
        .from('referral_events')
        .select('id, referral_id, from_status, to_status, note, created_at')
        .in('referral_id', refIds)
        .is('deleted_at', null)
        .order('created_at', { ascending: true })
    : { data: [] };

  const eventsByRef = new Map<string, Array<Record<string, unknown>>>();
  for (const ev of events ?? []) {
    const list = eventsByRef.get(ev.referral_id) ?? [];
    list.push({
      id: ev.id,
      fromStatus: ev.from_status,
      toStatus: ev.to_status,
      note: ev.note,
      createdAt: ev.created_at,
    });
    eventsByRef.set(ev.referral_id, list);
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  const tasksOnly = url.searchParams.get('tasksOnly') === 'true';

  let mapped = (referrals ?? []).map((r) => {
    const overdue = isReferralOverdue(r.due_by, r.status, todayIso);
    const needsFollowUp = r.status === 'missed' || overdue;
    return {
      id: r.id,
      patientId: r.patient_id,
      patientName: patientMap.get(r.patient_id)?.full_name ?? 'Unnamed Patient',
      fromDoctorId: r.from_doctor_id,
      facility: r.facility,
      speciality: r.speciality,
      urgency: r.urgency,
      dueBy: r.due_by,
      status: r.status,
      outcomeNote: r.outcome_note,
      isOverdue: overdue,
      needsFollowUp,
      events: eventsByRef.get(r.id) ?? [],
      createdAt: r.created_at,
    };
  });

  if (tasksOnly) {
    mapped = mapped.filter((r) => r.needsFollowUp);
  }

  // Sort missed/overdue tasks first
  mapped.sort((a, b) => {
    if (a.needsFollowUp !== b.needsFollowUp) return a.needsFollowUp ? -1 : 1;
    return a.dueBy.localeCompare(b.dueBy);
  });

  const { page, limit } = parsed.data;
  const start = (page - 1) * limit;
  const paged = mapped.slice(start, start + limit);

  await writeAuditLog({
    actorId: auth.actor.userId,
    action: 'referrals.viewed',
    entity: 'referral',
    ip: extractClientIp(request),
  });

  return NextResponse.json({
    items: paged,
    page,
    limit,
    total: mapped.length,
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
  if (!hasAllowedRole(auth.actor, ['doctor'])) {
    return apiError('FORBIDDEN', 'Only verified doctors can create specialist referrals', 403, requestId);
  }

  const routeKey = '/api/v1/referrals';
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

  const parsed = createReferralSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message ?? 'Invalid referral payload',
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
  const { data: created, error } = await admin.schema('clinical').rpc('create_referral', {
    p_patient_id: input.patientId,
    p_from_doctor_id: auth.actor.userId,
    p_facility: input.facility,
    p_speciality: input.speciality,
    p_urgency: input.urgency,
    p_due_by: input.dueBy,
    p_note: input.note,
    p_ip: extractClientIp(request),
  });

  if (error || !created || created.length === 0) {
    return apiError('DB_ERROR', 'Unable to create referral', 500, requestId);
  }

  const row = created[0]!;
  const responseBody = {
    referralId: row.referral_id,
    patientId: row.patient_id,
    status: row.status,
    dueBy: row.due_by,
  };

  await storeIdempotency(idempotencyKey, routeKey, auth.actor.userId, 201, responseBody);
  return NextResponse.json(responseBody, { status: 201 });
}
