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
    limit: url.searchParams.get('limit') ?? 25,
  });
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid pagination parameters', 400, requestId);
  }

  const { page, limit } = parsed.data;
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  const admin = createAdminSupabaseClient();
  const { data, count, error } = await admin
    .schema('ops')
    .from('audit_log')
    .select('id, actor_id, action, entity, entity_id, ip, at', { count: 'exact' })
    .order('at', { ascending: false })
    .range(from, to);

  if (error) {
    return apiError('DB_ERROR', 'Unable to load audit log', 500, requestId);
  }

  return NextResponse.json({
    items: (data ?? []).map((row) => ({
      id: row.id,
      actorId: row.actor_id,
      action: row.action,
      entity: row.entity,
      entityId: row.entity_id,
      ip: row.ip,
      at: row.at,
    })),
    page,
    limit,
    total: count ?? 0,
  });
}
