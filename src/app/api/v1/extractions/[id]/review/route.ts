import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  authenticateRequest,
  checkIdempotency,
  hasAllowedRole,
  storeIdempotency,
} from '@/lib/auth';
import { reviewExtractionSchema } from '@/lib/contracts';
import { resolveAuthorizedPatient } from '@/lib/patient-access';
import { apiError, createRequestId, extractClientIp, verifySameOrigin } from '@/lib/security';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import type { Json } from '@/types/database';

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

  if (!hasAllowedRole(auth.actor, ['health_worker', 'doctor'])) {
    return apiError('FORBIDDEN', 'Only verified health workers or doctors can verify extractions', 403, requestId);
  }

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError('VALIDATION_ERROR', 'Invalid extraction id', 400, requestId);
  }

  const routeKey = `/api/v1/extractions/${id}/review`;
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

  const parsed = reviewExtractionSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message ?? 'Invalid review payload',
      400,
      requestId
    );
  }

  const admin = createAdminSupabaseClient();
  const { data: ext } = await admin
    .schema('clinical')
    .from('extractions')
    .select('id, document_id')
    .eq('id', id)
    .is('deleted_at', null)
    .maybeSingle();

  if (!ext) {
    return apiError('EXTRACTION_NOT_FOUND', 'Extraction not found', 404, requestId);
  }

  const { data: doc } = await admin
    .schema('clinical')
    .from('documents')
    .select('patient_id')
    .eq('id', ext.document_id)
    .is('deleted_at', null)
    .maybeSingle();

  if (!doc) {
    return apiError('DOCUMENT_NOT_FOUND', 'Parent document not found', 404, requestId);
  }

  const access = await resolveAuthorizedPatient(auth.actor, doc.patient_id);
  if (!access.ok) {
    return apiError(access.code, access.message, access.status, requestId);
  }

  const { data: reviewedRows, error: rpcErr } = await admin
    .schema('clinical')
    .rpc('review_extraction', {
      p_extraction_id: id,
      p_reviewer_id: auth.actor.userId,
      p_decision: parsed.data.decision,
      p_conditions: parsed.data.conditions as unknown as Json,
      p_allergies: parsed.data.allergies as unknown as Json,
      p_ip: extractClientIp(request),
    });

  if (rpcErr || !reviewedRows || reviewedRows.length === 0) {
    return apiError('REVIEW_FAILED', 'Unable to save extraction review', 500, requestId);
  }

  const row = reviewedRows[0]!;
  const responseBody = {
    extractionId: row.extraction_id,
    documentId: row.document_id,
    patientId: row.patient_id,
    reviewStatus: row.review_status,
    conditionsAdded: row.conditions_added,
    allergiesAdded: row.allergies_added,
  };

  await storeIdempotency(idempotencyKey, routeKey, auth.actor.userId, 200, responseBody);
  return NextResponse.json(responseBody, { status: 200 });
}
