import { NextResponse } from 'next/server';
import { z } from 'zod';
import { authenticateRequest } from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit';
import { resolveAuthorizedPatient } from '@/lib/patient-access';
import { generateRevocableQrToken, hashQrToken } from '@/lib/qr';
import { checkRateLimit, rateLimitErrorResponse } from '@/lib/rate-limit';
import { apiError, createRequestId, extractClientIp, verifySameOrigin } from '@/lib/security';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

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

  const rl = await checkRateLimit('qr_resolve', auth.actor.userId);
  if (!rl.allowed) {
    return rateLimitErrorResponse(rl, requestId, 'Too many QR token requests');
  }

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError('VALIDATION_ERROR', 'Invalid patient id', 400, requestId);
  }

  const access = await resolveAuthorizedPatient(auth.actor, id);
  if (!access.ok) {
    return apiError(access.code, access.message, access.status, requestId);
  }

  const rawToken = generateRevocableQrToken();
  const tokenHash = hashQrToken(rawToken);

  const admin = createAdminSupabaseClient();
  const { error } = await admin
    .schema('core')
    .from('patients')
    .update({ qr_token_hash: tokenHash })
    .eq('id', id);

  if (error) {
    return apiError('DB_ERROR', 'Unable to issue QR token', 500, requestId);
  }

  await writeAuditLog({
    actorId: auth.actor.userId,
    action: 'patient.qr_issued',
    entity: 'patient',
    entityId: id,
    ip: extractClientIp(request),
  });

  return NextResponse.json({
    patientId: id,
    token: rawToken,
  });
}
