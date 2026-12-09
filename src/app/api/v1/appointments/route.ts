import { NextResponse } from 'next/server';
import {
  authenticateRequest,
  checkIdempotency,
  hasAllowedRole,
  storeIdempotency,
} from '@/lib/auth';
import { bookAppointmentSchema, paginationQuerySchema } from '@/lib/contracts';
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
    return apiError('FORBIDDEN', 'Role cannot view appointments', 403, requestId);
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
  let patientIds: string[] = [];

  if (auth.actor.role === 'patient') {
    const { data } = await admin
      .schema('core')
      .from('patients')
      .select('id')
      .eq('user_id', auth.actor.userId);
    patientIds = (data ?? []).map((p) => p.id);
  } else if (auth.actor.villageIds.length > 0) {
    const { data } = await admin
      .schema('core')
      .from('patients')
      .select('id')
      .in('village_id', auth.actor.villageIds);
    patientIds = (data ?? []).map((p) => p.id);
  }

  if (patientIds.length === 0) {
    return NextResponse.json({ items: [], page: parsed.data.page, limit: parsed.data.limit, total: 0 });
  }

  const { page, limit } = parsed.data;
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  const { data, count, error } = await admin
    .schema('clinical')
    .from('appointments')
    .select('id, patient_id, doctor_id, visit_id, slot, status, created_at', { count: 'exact' })
    .in('patient_id', patientIds)
    .is('deleted_at', null)
    .order('slot', { ascending: true })
    .range(from, to);

  if (error) {
    return apiError('DB_ERROR', 'Unable to load appointments', 500, requestId);
  }

  return NextResponse.json({
    items: (data ?? []).map((a) => ({
      id: a.id,
      patientId: a.patient_id,
      doctorId: a.doctor_id,
      visitId: a.visit_id,
      slot: a.slot,
      status: a.status,
      createdAt: a.created_at,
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
  if (!hasAllowedRole(auth.actor, ['patient', 'health_worker', 'doctor'])) {
    return apiError('FORBIDDEN', 'Role cannot book appointments', 403, requestId);
  }

  const routeKey = '/api/v1/appointments';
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

  const parsed = bookAppointmentSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message ?? 'Invalid appointment booking payload',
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
    return apiError('PATIENT_NOT_FOUND', 'patientId is required', 400, requestId);
  }

  const access = await resolveAuthorizedPatient(auth.actor, patientId);
  if (!access.ok) {
    return apiError(access.code, access.message, access.status, requestId);
  }

  const { data: booked, error } = await admin.schema('clinical').rpc('book_appointment', {
    p_patient_id: patientId,
    p_visit_id: parsed.data.visitId,
    p_slot: parsed.data.slot,
    p_actor_id: auth.actor.userId,
    p_ip: extractClientIp(request),
  });

  if (error || !booked || booked.length === 0) {
    const isTaken = error?.code === '23505';
    return apiError(
      isTaken ? 'SLOT_TAKEN' : 'BOOKING_FAILED',
      isTaken ? 'That slot is already booked' : 'Unable to book appointment',
      isTaken ? 409 : 400,
      requestId
    );
  }

  const row = booked[0]!;
  const responseBody = {
    appointmentId: row.appointment_id,
    patientId: row.patient_id,
    doctorId: row.doctor_id,
    visitId: row.visit_id,
    slot: row.slot,
    status: row.status,
  };

  await storeIdempotency(idempotencyKey, routeKey, auth.actor.userId, 201, responseBody);
  return NextResponse.json(responseBody, { status: 201 });
}
