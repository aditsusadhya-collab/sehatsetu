import { NextResponse } from 'next/server';
import { authenticateRequest, hasAllowedRole } from '@/lib/auth';
import { paginationQuerySchema } from '@/lib/contracts';
import { checkRateLimit } from '@/lib/rate-limit';
import { apiError, createRequestId } from '@/lib/security';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

export async function GET(request: Request) {
  const requestId = createRequestId();
  const auth = await authenticateRequest();
  if (!auth.ok) {
    return apiError(auth.code, auth.message, auth.status, requestId);
  }
  if (!hasAllowedRole(auth.actor, ['admin'])) {
    return apiError('FORBIDDEN', 'Administrator access required', 403, requestId);
  }

  const rl = await checkRateLimit('admin', auth.actor.userId);
  if (!rl.allowed) {
    return apiError('RATE_LIMITED', 'Rate limit exceeded', 429, requestId);
  }

  const url = new URL(request.url);
  const parsed = paginationQuerySchema.safeParse({
    page: url.searchParams.get('page') ?? 1,
    limit: url.searchParams.get('limit') ?? 20,
  });
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid pagination parameters', 400, requestId);
  }

  const { page, limit } = parsed.data;
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  const admin = createAdminSupabaseClient();
  const { data: users, count, error } = await admin
    .schema('core')
    .from('users')
    .select('id, full_name, phone, role, status, created_at', { count: 'exact' })
    .in('role', ['health_worker', 'doctor', 'pharmacist'])
    .order('created_at', { ascending: false })
    .range(from, to);

  if (error) {
    return apiError('DB_ERROR', 'Failed to fetch staff list', 500, requestId);
  }

  const userIds = (users ?? []).map((u) => u.id);
  const { data: staffRows } = userIds.length
    ? await admin
        .schema('core')
        .from('staff')
        .select('user_id, registration_no, village_ids, verified_at')
        .in('user_id', userIds)
    : { data: [] };

  const staffByUserId = new Map((staffRows ?? []).map((s) => [s.user_id, s]));

  const items = (users ?? []).map((u) => {
    const s = staffByUserId.get(u.id);
    return {
      userId: u.id,
      fullName: u.full_name,
      phone: u.phone,
      role: u.role as 'health_worker' | 'doctor' | 'pharmacist',
      status: u.status,
      registrationNo: s?.registration_no ?? '',
      villageIds: s?.village_ids ?? [],
      verifiedAt: s?.verified_at ?? null,
      createdAt: u.created_at,
    };
  });

  return NextResponse.json({
    items,
    page,
    limit,
    total: count ?? 0,
  });
}
