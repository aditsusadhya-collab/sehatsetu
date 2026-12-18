import { NextResponse } from 'next/server';
import { authenticateRequest, hasAllowedRole } from '@/lib/auth';
import { paginationQuerySchema } from '@/lib/contracts';
import { apiError, createRequestId } from '@/lib/security';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

export async function GET(request: Request) {
  const requestId = createRequestId();
  const auth = await authenticateRequest();
  if (!auth.ok) {
    return apiError(auth.code, auth.message, auth.status, requestId);
  }

  if (!hasAllowedRole(auth.actor, ['health_worker', 'doctor'])) {
    return apiError('FORBIDDEN', 'Only verified health workers or doctors can review extractions', 403, requestId);
  }

  const url = new URL(request.url);
  const parsed = paginationQuerySchema.safeParse({
    page: url.searchParams.get('page') ?? 1,
    limit: url.searchParams.get('limit') ?? 20,
  });
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid pagination parameters', 400, requestId);
  }

  if (auth.actor.villageIds.length === 0) {
    return NextResponse.json({ items: [], page: parsed.data.page, limit: parsed.data.limit, total: 0 });
  }

  const admin = createAdminSupabaseClient();
  const { data: patients } = await admin
    .schema('core')
    .from('patients')
    .select('id, full_name, village_id')
    .in('village_id', auth.actor.villageIds);

  const patientIds = (patients ?? []).map((p) => p.id);
  if (patientIds.length === 0) {
    return NextResponse.json({ items: [], page: parsed.data.page, limit: parsed.data.limit, total: 0 });
  }

  const patientMap = new Map((patients ?? []).map((p) => [p.id, p]));
  const { data: docs } = await admin
    .schema('clinical')
    .from('documents')
    .select('id, patient_id, file_name, mime, status, storage_path, created_at')
    .in('patient_id', patientIds)
    .is('deleted_at', null);

  const docIds = (docs ?? []).map((d) => d.id);
  if (docIds.length === 0) {
    return NextResponse.json({
      items: [],
      failedDocuments: [],
      page: parsed.data.page,
      limit: parsed.data.limit,
      total: 0,
    });
  }

  const docMap = new Map((docs ?? []).map((d) => [d.id, d]));
  const { page, limit } = parsed.data;
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  const { data: extractions, count, error } = await admin
    .schema('clinical')
    .from('extractions')
    .select('*', { count: 'exact' })
    .in('document_id', docIds)
    .eq('review_status', 'unverified')
    .is('deleted_at', null)
    .order('created_at', { ascending: true })
    .range(from, to);

  if (error) {
    return apiError('DB_ERROR', 'Unable to load pending extractions', 500, requestId);
  }

  const items = await Promise.all(
    (extractions ?? []).map(async (ext) => {
      const doc = docMap.get(ext.document_id);
      const patient = doc ? patientMap.get(doc.patient_id) : undefined;
      let signedViewUrl: string | null = null;
      if (doc?.storage_path) {
        const { data: signed } = await admin.storage
          .from('patient-records')
          .createSignedUrl(doc.storage_path, 120);
        signedViewUrl = signed?.signedUrl ?? null;
      }

      return {
        extractionId: ext.id,
        documentId: ext.document_id,
        patientId: doc?.patient_id ?? null,
        patientName: patient?.full_name ?? 'Unnamed Patient',
        fileName: doc?.file_name ?? 'record',
        mime: doc?.mime ?? 'application/octet-stream',
        signedViewUrl,
        rawText: ext.raw_text,
        structured: ext.structured_json,
        confidence: ext.confidence,
        reviewStatus: ext.review_status,
        createdAt: ext.created_at,
      };
    })
  );

  const failedDocs = (docs ?? []).filter((d) => d.status === 'failed');
  const outboxErrorByDocId = new Map<string, string>();
  if (failedDocs.length > 0) {
    const outboxKeys = failedDocs.map((d) => `ocr.extract:${d.id}`);
    const { data: failedOutboxRows } = await admin
      .schema('ops')
      .from('outbox')
      .select('idempotency_key, last_error')
      .in('idempotency_key', outboxKeys);
    for (const row of failedOutboxRows ?? []) {
      if (row.idempotency_key && row.last_error) {
        const docId = row.idempotency_key.replace(/^ocr\.extract:/, '');
        outboxErrorByDocId.set(docId, row.last_error);
      }
    }
  }

  const failedDocuments = await Promise.all(
    failedDocs.map(async (doc) => {
      const patient = patientMap.get(doc.patient_id);
      let signedViewUrl: string | null = null;
      if (doc.storage_path) {
        const { data: signed } = await admin.storage
          .from('patient-records')
          .createSignedUrl(doc.storage_path, 120);
        signedViewUrl = signed?.signedUrl ?? null;
      }
      return {
        documentId: doc.id,
        patientId: doc.patient_id,
        patientName: patient?.full_name ?? 'Unnamed Patient',
        fileName: doc.file_name ?? 'record',
        mime: doc.mime ?? 'application/octet-stream',
        signedViewUrl,
        failureReason:
          outboxErrorByDocId.get(doc.id) ??
          'Machine extraction failed. Upload a photo, or try again with a different file.',
        createdAt: doc.created_at,
      };
    })
  );

  return NextResponse.json({
    items,
    failedDocuments,
    page,
    limit,
    total: count ?? 0,
  });
}
