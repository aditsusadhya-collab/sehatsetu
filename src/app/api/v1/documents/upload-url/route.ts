import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  authenticateRequest,
  checkIdempotency,
  storeIdempotency,
} from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit';
import { createUploadUrlSchema } from '@/lib/contracts';
import { sanitizeFileName } from '@/lib/files';
import { hasActiveConsent, resolveAuthorizedPatient } from '@/lib/patient-access';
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

  const rl = await checkRateLimit('upload', auth.actor.userId);
  if (!rl.allowed) {
    return rateLimitErrorResponse(rl, requestId, 'Too many upload requests');
  }

  const routeKey = '/api/v1/documents/upload-url';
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

  const parsed = createUploadUrlSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message ?? 'Invalid upload parameters',
      400,
      requestId
    );
  }

  const input = parsed.data;
  const access = await resolveAuthorizedPatient(auth.actor, input.patientId);
  if (!access.ok) {
    return apiError(access.code, access.message, access.status, requestId);
  }

  const uploadConsented = await hasActiveConsent(input.patientId, 'record_upload');
  if (!uploadConsented) {
    return apiError(
      'CONSENT_REQUIRED',
      'Patient consent for record_upload is required before uploading files',
      403,
      requestId
    );
  }

  const documentId = crypto.randomUUID();
  const safeName = sanitizeFileName(input.fileName);
  const storagePath = `${input.patientId}/${documentId}-${safeName}`;

  const admin = createAdminSupabaseClient();
  const { error: insertErr } = await admin
    .schema('clinical')
    .from('documents')
    .insert({
      id: documentId,
      patient_id: input.patientId,
      storage_path: storagePath,
      mime: input.declaredMime,
      size_bytes: input.sizeBytes,
      file_name: safeName,
      status: 'pending',
      created_by: auth.actor.userId,
    });

  if (insertErr) {
    return apiError('DB_ERROR', 'Unable to initialize document upload', 500, requestId);
  }

  const { data: signedData, error: signErr } = await admin.storage
    .from('patient-records')
    .createSignedUploadUrl(storagePath);

  if (signErr || !signedData) {
    return apiError('STORAGE_ERROR', 'Unable to create signed upload URL', 500, requestId);
  }

  await writeAuditLog({
    actorId: auth.actor.userId,
    action: 'document.upload_requested',
    entity: 'document',
    entityId: documentId,
    ip: extractClientIp(request),
  });

  const responseBody = {
    documentId,
    storagePath,
    uploadUrl: signedData.signedUrl,
    token: signedData.token,
  };

  await storeIdempotency(idempotencyKey, routeKey, auth.actor.userId, 201, responseBody);
  return NextResponse.json(responseBody, { status: 201 });
}
