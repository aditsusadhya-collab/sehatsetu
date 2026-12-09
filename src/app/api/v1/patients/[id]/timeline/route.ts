import { NextResponse } from 'next/server';
import { z } from 'zod';
import { authenticateRequest } from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit';
import { paginationQuerySchema } from '@/lib/contracts';
import { resolveAuthorizedPatient } from '@/lib/patient-access';
import { apiError, createRequestId, extractClientIp } from '@/lib/security';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

const uuidSchema = z.string().uuid();

export interface TimelineItem {
  id: string;
  kind: 'condition' | 'allergy' | 'document' | 'encounter' | 'vital' | 'prescription';
  title: string;
  subtitle: string;
  status: string;
  verified: boolean;
  occurredAt: string;
  documentId?: string;
  extractionId?: string;
}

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
    return apiError('VALIDATION_ERROR', 'Invalid patient id', 400, requestId);
  }

  const url = new URL(request.url);
  const parsedPagination = paginationQuerySchema.safeParse({
    page: url.searchParams.get('page') ?? 1,
    limit: url.searchParams.get('limit') ?? 50,
  });
  if (!parsedPagination.success) {
    return apiError('VALIDATION_ERROR', 'Invalid pagination parameters', 400, requestId);
  }

  const access = await resolveAuthorizedPatient(auth.actor, id);
  if (!access.ok) {
    return apiError(access.code, access.message, access.status, requestId);
  }

  const admin = createAdminSupabaseClient();
  const [conditionsRes, allergiesRes, documentsRes, encountersRes, vitalsRes, prescriptionsRes] =
    await Promise.all([
      admin
        .schema('clinical')
        .from('conditions')
        .select('id, name, code, status, source, verified_by, created_at')
        .eq('patient_id', id)
        .is('deleted_at', null),
      admin
        .schema('clinical')
        .from('allergies')
        .select('id, substance, severity, verified_by, created_at')
        .eq('patient_id', id)
        .is('deleted_at', null),
      admin
        .schema('clinical')
        .from('documents')
        .select('id, file_name, mime, status, created_at')
        .eq('patient_id', id)
        .is('deleted_at', null)
        .neq('status', 'orphaned'),
      admin
        .schema('clinical')
        .from('encounters')
        .select('id, complaints, diagnosis, follow_up_on, created_at')
        .eq('patient_id', id)
        .is('deleted_at', null),
      admin
        .schema('clinical')
        .from('vitals')
        .select('id, type, systolic, diastolic, value, unit, measured_at')
        .eq('patient_id', id)
        .is('deleted_at', null),
      admin
        .schema('clinical')
        .from('prescriptions')
        .select('id, status, created_at')
        .eq('patient_id', id)
        .is('deleted_at', null),
    ]);

  const rxIds = (prescriptionsRes.data ?? []).map((p) => p.id);
  const [rxItemsRes, medsRes] = rxIds.length
    ? await Promise.all([
        admin
          .schema('clinical')
          .from('prescription_items')
          .select('prescription_id, medicine_id, dose, times_per_day')
          .in('prescription_id', rxIds)
          .is('deleted_at', null),
        admin.schema('pharmacy').from('medicines').select('id, generic_name, strength'),
      ])
    : [{ data: [] }, { data: [] }];

  const medMap = new Map((medsRes.data ?? []).map((m) => [m.id, `${m.generic_name} ${m.strength}`]));
  const rxSummaryMap = new Map<string, string[]>();
  for (const item of rxItemsRes.data ?? []) {
    const label = `${medMap.get(item.medicine_id) ?? 'Medicine'} (${item.dose}, ${item.times_per_day}x/day)`;
    const arr = rxSummaryMap.get(item.prescription_id) ?? [];
    arr.push(label);
    rxSummaryMap.set(item.prescription_id, arr);
  }

  const docIds = (documentsRes.data ?? []).map((d) => d.id);
  const { data: extractions } = docIds.length
    ? await admin
        .schema('clinical')
        .from('extractions')
        .select('id, document_id, review_status, confidence')
        .in('document_id', docIds)
        .is('deleted_at', null)
    : { data: [] };

  const extractionByDoc = new Map((extractions ?? []).map((e) => [e.document_id, e]));

  const entries: TimelineItem[] = [];

  for (const c of conditionsRes.data ?? []) {
    entries.push({
      id: c.id,
      kind: 'condition',
      title: c.name,
      subtitle: `Source: ${c.source}${c.code ? ` · Code: ${c.code}` : ''}`,
      status: c.status,
      verified: Boolean(c.verified_by) || c.source === 'clinician',
      occurredAt: c.created_at,
    });
  }

  for (const a of allergiesRes.data ?? []) {
    entries.push({
      id: a.id,
      kind: 'allergy',
      title: `Allergy: ${a.substance}`,
      subtitle: `Severity: ${a.severity}`,
      status: a.verified_by ? 'verified' : 'unverified',
      verified: Boolean(a.verified_by),
      occurredAt: a.created_at,
    });
  }

  for (const d of documentsRes.data ?? []) {
    const ext = extractionByDoc.get(d.id);
    const reviewStatus = ext?.review_status ?? d.status;
    entries.push({
      id: d.id,
      kind: 'document',
      title: d.file_name ?? 'Uploaded record',
      subtitle: ext
        ? `OCR extraction (${ext.review_status})`
        : `Document status: ${d.status}`,
      status: reviewStatus,
      verified: ext?.review_status === 'verified',
      occurredAt: d.created_at,
      documentId: d.id,
      extractionId: ext?.id,
    });
  }

  for (const e of encountersRes.data ?? []) {
    entries.push({
      id: e.id,
      kind: 'encounter',
      title: `Doctor Visit: ${e.diagnosis}`,
      subtitle: `${e.complaints}${e.follow_up_on ? ` · Follow-up: ${e.follow_up_on}` : ''}`,
      status: 'verified',
      verified: true,
      occurredAt: e.created_at,
    });
  }

  for (const rx of prescriptionsRes.data ?? []) {
    const summary = rxSummaryMap.get(rx.id)?.join(', ') || 'Prescription issued';
    entries.push({
      id: rx.id,
      kind: 'prescription',
      title: 'Doctor Prescription',
      subtitle: summary,
      status: rx.status,
      verified: true,
      occurredAt: rx.created_at,
    });
  }

  for (const v of vitalsRes.data ?? []) {
    const reading =
      v.type === 'bp' ? `${v.systolic ?? '-'}/${v.diastolic ?? '-'} ${v.unit}` : `${v.value ?? '-'} ${v.unit}`;
    entries.push({
      id: v.id,
      kind: 'vital',
      title: `Vital (${v.type}): ${reading}`,
      subtitle: 'Recorded reading',
      status: 'recorded',
      verified: true,
      occurredAt: v.measured_at,
    });
  }

  entries.sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt));

  const { page, limit } = parsedPagination.data;
  const start = (page - 1) * limit;
  const paged = entries.slice(start, start + limit);

  await writeAuditLog({
    actorId: auth.actor.userId,
    action: 'patient.timeline_viewed',
    entity: 'patient',
    entityId: id,
    ip: extractClientIp(request),
  });

  return NextResponse.json({
    patientId: id,
    items: paged,
    page,
    limit,
    total: entries.length,
  });
}
