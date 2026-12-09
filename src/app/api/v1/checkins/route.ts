import { NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth';
import { paginationQuerySchema } from '@/lib/contracts';
import { resolveAuthorizedPatient } from '@/lib/patient-access';
import { apiError, createRequestId } from '@/lib/security';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

export async function GET(request: Request) {
  const requestId = createRequestId();
  const auth = await authenticateRequest();
  if (!auth.ok) {
    return apiError(auth.code, auth.message, auth.status, requestId);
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

  const { page, limit } = parsed.data;
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  const { data, count, error } = await admin
    .schema('clinical')
    .from('checkins')
    .select('id, patient_id, due_on, answers_json, side_effects, summary, status, created_at', {
      count: 'exact',
    })
    .eq('patient_id', patientId)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .range(from, to);

  if (error) {
    return apiError('DB_ERROR', 'Unable to load check-ins', 500, requestId);
  }

  return NextResponse.json({
    patientId,
    items: (data ?? []).map((c) => ({
      id: c.id,
      dueOn: c.due_on,
      answers: c.answers_json,
      sideEffects: c.side_effects,
      summary: c.summary,
      status: c.status,
      createdAt: c.created_at,
    })),
    page,
    limit,
    total: count ?? 0,
  });
}
