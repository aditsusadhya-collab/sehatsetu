import { NextResponse } from 'next/server';
import { z } from 'zod';
import { authenticateRequest, checkIdempotency, hasAllowedRole, storeIdempotency } from '@/lib/auth';
import { staffVerifySchema } from '@/lib/contracts';
import { checkRateLimit } from '@/lib/rate-limit';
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
  if (!hasAllowedRole(auth.actor, ['admin'])) {
    return apiError('FORBIDDEN', 'Only administrators can verify staff accounts', 403, requestId);
  }

  const rl = await checkRateLimit('admin', auth.actor.userId);
  if (!rl.allowed) {
    return apiError('RATE_LIMITED', 'Rate limit exceeded', 429, requestId);
  }

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError('VALIDATION_ERROR', 'Invalid staff user id', 400, requestId);
  }

  const routeKey = `/api/v1/staff/${id}/verify`;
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

  const parsed = staffVerifySchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message ?? 'Invalid verification payload',
      400,
      requestId
    );
  }

  const ip = extractClientIp(request);
  const admin = createAdminSupabaseClient();

  if (parsed.data.villageIds.length > 0) {
    const { data: villages } = await admin
      .schema('core')
      .from('villages')
      .select('id')
      .in('id', parsed.data.villageIds);

    if ((villages?.length ?? 0) !== parsed.data.villageIds.length) {
      return apiError('VILLAGE_NOT_FOUND', 'One or more village IDs do not exist', 400, requestId);
    }
  }

  const { data, error } = await admin.schema('ops').rpc('admin_verify_staff', {
    p_target_user_id: id,
    p_village_ids: parsed.data.villageIds,
    p_status: parsed.data.status,
    p_actor_id: auth.actor.userId,
    p_ip: ip,
  });

  if (error || !data || data.length === 0) {
    const isMissing = error?.code === 'P0002';
    return apiError(
      isMissing ? 'NOT_FOUND' : 'VERIFY_FAILED',
      isMissing ? 'Staff user not found' : 'Unable to update staff verification',
      isMissing ? 404 : 400,
      requestId
    );
  }

  const row = data[0]!;
  const responseBody = {
    userId: row.user_id,
    role: row.role,
    status: row.status,
    villageIds: row.village_ids,
    verifiedAt: row.verified_at,
    verifiedBy: row.verified_by,
  };

  await storeIdempotency(idempotencyKey, routeKey, auth.actor.userId, 200, responseBody);
  return NextResponse.json(responseBody, { status: 200 });
}
