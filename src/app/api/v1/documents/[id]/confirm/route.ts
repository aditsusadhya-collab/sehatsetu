import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  authenticateRequest,
  checkIdempotency,
  storeIdempotency,
} from '@/lib/auth';
import { MAX_DOCUMENT_BYTES } from '@/lib/contracts';
import { detectMimeFromBytes, sha256Hex } from '@/lib/files';
import { processOutboxBatch } from '@/lib/outbox';
import { hasActiveConsent, resolveAuthorizedPatient } from '@/lib/patient-access';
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

  const rl = await checkRateLimit('ai', auth.actor.userId);
  if (!rl.allowed) {
    return rateLimitErrorResponse(rl, requestId, 'Too many document confirmation / OCR requests');
  }

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError('VALIDATION_ERROR', 'Invalid document id', 400, requestId);
  }

  const routeKey = `/api/v1/documents/${id}/confirm`;
  const idempotencyKey = request.headers.get('idempotency-key');
  const cached = await checkIdempotency(idempotencyKey, routeKey, auth.actor.userId);
  if (cached) {
    return NextResponse.json(cached.responseJson, { status: cached.statusCode });
  }

  const admin = createAdminSupabaseClient();
  const { data: doc } = await admin
    .schema('clinical')
    .from('documents')
    .select('*')
    .eq('id', id)
    .is('deleted_at', null)
    .maybeSingle();

  if (!doc) {
    return apiError('DOCUMENT_NOT_FOUND', 'Document not found', 404, requestId);
  }

  const access = await resolveAuthorizedPatient(auth.actor, doc.patient_id);
  if (!access.ok) {
    return apiError(access.code, access.message, access.status, requestId);
  }

  const { data: blob, error: dlErr } = await admin.storage
    .from('patient-records')
    .download(doc.storage_path);

  if (dlErr || !blob) {
    return apiError('FILE_NOT_UPLOADED', 'Uploaded file was not found in storage', 400, requestId);
  }

  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_DOCUMENT_BYTES) {
    await admin.storage.from('patient-records').remove([doc.storage_path]);
    return apiError('FILE_TOO_LARGE', 'File must be between 1 byte and 10 MB', 400, requestId);
  }

  const detectedMime = detectMimeFromBytes(bytes);
  if (!detectedMime) {
    await admin.storage.from('patient-records').remove([doc.storage_path]);
    return apiError(
      'UNSUPPORTED_FILE_CONTENT',
      'File content does not match allowed JPEG, PNG, WEBP, or PDF formats',
      400,
      requestId
    );
  }

  const digest = sha256Hex(bytes);
  const aiOcrConsented = await hasActiveConsent(doc.patient_id, 'ai_ocr');

  const { data: confirmedRows, error: rpcErr } = await admin
    .schema('clinical')
    .rpc('confirm_document_upload', {
      p_document_id: doc.id,
      p_actor_id: auth.actor.userId,
      p_sha256: digest,
      p_mime: detectedMime,
      p_size_bytes: bytes.byteLength,
      p_enqueue_ocr: aiOcrConsented,
      p_ip: extractClientIp(request),
    });

  if (rpcErr || !confirmedRows || confirmedRows.length === 0) {
    return apiError('CONFIRM_FAILED', 'Unable to confirm uploaded document', 500, requestId);
  }

  // Trigger best-effort immediate outbox processing if LLM env is configured
  if (aiOcrConsented && process.env.LLM_API_KEY) {
    await processOutboxBatch(5).catch(() => undefined);
  }

  const confirmed = confirmedRows[0]!;
  const { data: latestDoc } = await admin
    .schema('clinical')
    .from('documents')
    .select('status')
    .eq('id', doc.id)
    .maybeSingle();

  const ocrFailed = latestDoc?.status === 'failed';
  const responseBody = {
    documentId: confirmed.document_id,
    patientId: confirmed.patient_id,
    status: latestDoc?.status ?? confirmed.status,
    mime: detectedMime,
    sizeBytes: bytes.byteLength,
    sha256: digest,
    ocrEnqueued: aiOcrConsented,
    ocrFailed,
    ...(ocrFailed
      ? {
          ocrMessage:
            'Extraction failed for this file or provider. Upload a photo, or try again with a different file.',
        }
      : {}),
  };

  await storeIdempotency(idempotencyKey, routeKey, auth.actor.userId, 200, responseBody);
  return NextResponse.json(responseBody, { status: 200 });
}
