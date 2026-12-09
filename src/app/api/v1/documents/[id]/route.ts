import { NextResponse } from 'next/server';
import { z } from 'zod';
import { authenticateRequest } from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit';
import { resolveAuthorizedPatient } from '@/lib/patient-access';
import { apiError, createRequestId, extractClientIp } from '@/lib/security';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

const uuidSchema = z.string().uuid();

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = createRequestId();
  const auth = await authenticateRequest();
  if (!auth.ok) {
    return apiError(auth.code, auth.message, auth.status, requestId);
  }

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError('VALIDATION_ERROR', 'Invalid document id', 400, requestId);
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

  const { data: extraction } = await admin
    .schema('clinical')
    .from('extractions')
    .select('id, raw_text, structured_json, confidence, review_status, reviewed_by, reviewed_at, created_at')
    .eq('document_id', doc.id)
    .is('deleted_at', null)
    .maybeSingle();

  let signedViewUrl: string | null = null;
  if (doc.status !== 'pending' && doc.status !== 'orphaned') {
    const { data: signed } = await admin.storage
      .from('patient-records')
      .createSignedUrl(doc.storage_path, 120);
    signedViewUrl = signed?.signedUrl ?? null;
  }

  await writeAuditLog({
    actorId: auth.actor.userId,
    action: 'document.viewed',
    entity: 'document',
    entityId: doc.id,
    ip: extractClientIp(request),
  });

  return NextResponse.json({
    id: doc.id,
    patientId: doc.patient_id,
    fileName: doc.file_name,
    mime: doc.mime,
    sizeBytes: doc.size_bytes,
    status: doc.status,
    signedViewUrl,
    createdAt: doc.created_at,
    extraction: extraction
      ? {
          id: extraction.id,
          rawText: extraction.raw_text,
          structured: extraction.structured_json,
          confidence: extraction.confidence,
          reviewStatus: extraction.review_status,
          reviewedBy: extraction.reviewed_by,
          reviewedAt: extraction.reviewed_at,
        }
      : null,
  });
}
