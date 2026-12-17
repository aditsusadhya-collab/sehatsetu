import { NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit';
import { resolveQrSchema } from '@/lib/contracts';
import { resolveAuthorizedPatient } from '@/lib/patient-access';
import { hashQrToken } from '@/lib/qr';
import { checkRateLimit, rateLimitErrorResponse } from '@/lib/rate-limit';
import { apiError, createRequestId, extractClientIp, verifySameOrigin } from '@/lib/security';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

export async function POST(request: Request) {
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
    return rateLimitErrorResponse(rl, requestId, 'Too many QR resolve requests');
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError('INVALID_JSON', 'Request body must be valid JSON', 400, requestId);
  }

  const parsed = resolveQrSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid QR token format', 400, requestId);
  }

  const tokenHash = hashQrToken(parsed.data.token);
  const admin = createAdminSupabaseClient();
  const { data: patient } = await admin
    .schema('core')
    .from('patients')
    .select('id')
    .eq('qr_token_hash', tokenHash)
    .maybeSingle();

  if (!patient) {
    await writeAuditLog({
      actorId: auth.actor.userId,
      action: 'patient.qr_resolve_rejected',
      entity: 'patient',
      entityId: null,
      ip: extractClientIp(request),
    });
    return apiError('QR_NOT_FOUND', 'QR token is invalid or has been revoked', 404, requestId);
  }

  const access = await resolveAuthorizedPatient(auth.actor, patient.id);
  if (!access.ok) {
    await writeAuditLog({
      actorId: auth.actor.userId,
      action: 'patient.qr_resolve_forbidden',
      entity: 'patient',
      entityId: patient.id,
      ip: extractClientIp(request),
    });
    return apiError(access.code, access.message, access.status, requestId);
  }

  await writeAuditLog({
    actorId: auth.actor.userId,
    action: 'patient.qr_resolved',
    entity: 'patient',
    entityId: access.patient.id,
    ip: extractClientIp(request),
  });

  return NextResponse.json({
    patientId: access.patient.id,
    villageId: access.patient.village_id,
    fullName: access.patient.full_name,
    dob: access.patient.dob,
    sex: access.patient.sex,
  });
}
