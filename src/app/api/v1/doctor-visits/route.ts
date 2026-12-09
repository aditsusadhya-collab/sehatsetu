import { NextResponse } from 'next/server';
import {
  authenticateRequest,
  checkIdempotency,
  hasAllowedRole,
  storeIdempotency,
} from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit';
import { createDoctorVisitSchema, paginationQuerySchema } from '@/lib/contracts';
import { apiError, createRequestId, extractClientIp, verifySameOrigin } from '@/lib/security';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

export async function GET(request: Request) {
  const requestId = createRequestId();
  const auth = await authenticateRequest();
  if (!auth.ok) {
    return apiError(auth.code, auth.message, auth.status, requestId);
  }
  if (!hasAllowedRole(auth.actor, ['patient', 'health_worker', 'doctor'])) {
    return apiError('FORBIDDEN', 'Role cannot view doctor visits', 403, requestId);
  }

  const url = new URL(request.url);
  const parsed = paginationQuerySchema.safeParse({
    page: url.searchParams.get('page') ?? 1,
    limit: url.searchParams.get('limit') ?? 20,
  });
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid pagination parameters', 400, requestId);
  }

  const admin = createAdminSupabaseClient();
  let villageIds: string[] = [];

  if (auth.actor.role === 'patient') {
    const { data: pat } = await admin
      .schema('core')
      .from('patients')
      .select('village_id')
      .eq('user_id', auth.actor.userId)
      .maybeSingle();
    if (pat) villageIds = [pat.village_id];
  } else {
    villageIds = auth.actor.villageIds;
  }

  if (villageIds.length === 0) {
    return NextResponse.json({ items: [], page: parsed.data.page, limit: parsed.data.limit, total: 0 });
  }

  const { page, limit } = parsed.data;
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  const { data, count, error } = await admin
    .schema('clinical')
    .from('doctor_visits')
    .select('id, village_id, doctor_id, date, status, created_at', { count: 'exact' })
    .in('village_id', villageIds)
    .is('deleted_at', null)
    .order('date', { ascending: true })
    .range(from, to);

  if (error) {
    return apiError('DB_ERROR', 'Unable to load doctor visits', 500, requestId);
  }

  const { data: villages } = await admin
    .schema('core')
    .from('villages')
    .select('id, name, district')
    .in('id', villageIds);
  const villageMap = new Map((villages ?? []).map((v) => [v.id, v]));

  return NextResponse.json({
    items: (data ?? []).map((v) => ({
      id: v.id,
      villageId: v.village_id,
      villageName: villageMap.get(v.village_id)?.name ?? 'Village',
      doctorId: v.doctor_id,
      date: v.date,
      status: v.status,
      createdAt: v.created_at,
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
  if (!hasAllowedRole(auth.actor, ['doctor'])) {
    return apiError('FORBIDDEN', 'Only verified doctors can schedule village visits', 403, requestId);
  }

  const routeKey = '/api/v1/doctor-visits';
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

  const parsed = createDoctorVisitSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message ?? 'Invalid doctor visit details',
      400,
      requestId
    );
  }

  if (!auth.actor.villageIds.includes(parsed.data.villageId)) {
    return apiError('FORBIDDEN_VILLAGE', 'Village is outside your assignment', 403, requestId);
  }

  const admin = createAdminSupabaseClient();
  const { data: created, error } = await admin
    .schema('clinical')
    .from('doctor_visits')
    .insert({
      village_id: parsed.data.villageId,
      doctor_id: auth.actor.userId,
      date: parsed.data.date,
      status: parsed.data.status,
      created_by: auth.actor.userId,
    })
    .select('id, village_id, doctor_id, date, status, created_at')
    .single();

  if (error || !created) {
    return apiError('DB_ERROR', 'Unable to schedule doctor visit', 500, requestId);
  }

  await writeAuditLog({
    actorId: auth.actor.userId,
    action: 'doctor_visit.created',
    entity: 'doctor_visit',
    entityId: created.id,
    ip: extractClientIp(request),
  });

  const responseBody = {
    id: created.id,
    villageId: created.village_id,
    doctorId: created.doctor_id,
    date: created.date,
    status: created.status,
    createdAt: created.created_at,
  };

  await storeIdempotency(idempotencyKey, routeKey, auth.actor.userId, 201, responseBody);
  return NextResponse.json(responseBody, { status: 201 });
}
