import { NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit';
import {
  consentPurposeSchema,
  grantConsentSchema,
  revokeConsentSchema,
} from '@/lib/contracts';
import { resolveAuthorizedPatient } from '@/lib/patient-access';
import { getAiProviderDisclosure } from '@/lib/ai/provider-info';
import { apiError, createRequestId, extractClientIp, verifySameOrigin } from '@/lib/security';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

async function resolveOwnOrTargetPatientId(
  actorUserId: string,
  requestedPatientId?: string
): Promise<string | null> {
  const admin = createAdminSupabaseClient();
  if (requestedPatientId) {
    return requestedPatientId;
  }
  const { data } = await admin
    .schema('core')
    .from('patients')
    .select('id')
    .eq('user_id', actorUserId)
    .maybeSingle();
  return data?.id ?? null;
}

export async function GET(request: Request) {
  const requestId = createRequestId();
  const auth = await authenticateRequest();
  if (!auth.ok) {
    return apiError(auth.code, auth.message, auth.status, requestId);
  }

  const url = new URL(request.url);
  const requestedPatientId = url.searchParams.get('patientId') ?? undefined;
  const patientId = await resolveOwnOrTargetPatientId(auth.actor.userId, requestedPatientId);
  if (!patientId) {
    return apiError('PATIENT_NOT_FOUND', 'Patient record not found', 404, requestId);
  }

  const access = await resolveAuthorizedPatient(auth.actor, patientId);
  if (!access.ok) {
    return apiError(access.code, access.message, access.status, requestId);
  }

  const admin = createAdminSupabaseClient();
  const { data, error } = await admin
    .schema('core')
    .from('consents')
    .select('id, purpose, granted_at, revoked_at')
    .eq('patient_id', patientId)
    .order('granted_at', { ascending: false });

  if (error) {
    return apiError('DB_ERROR', 'Unable to load consents', 500, requestId);
  }

  const purposes = consentPurposeSchema.options.map((purpose) => {
    const active = (data ?? []).find((c) => c.purpose === purpose && c.revoked_at === null);
    const latest = (data ?? []).find((c) => c.purpose === purpose);
    return {
      purpose,
      granted: Boolean(active),
      grantedAt: active?.granted_at ?? latest?.granted_at ?? null,
      revokedAt: active ? null : latest?.revoked_at ?? null,
    };
  });

  return NextResponse.json({
    patientId,
    items: purposes,
    aiProcessingNotice: getAiProviderDisclosure(process.env.LLM_PROVIDER),
  });
}

export async function POST(request: Request) {
  const requestId = createRequestId();
  if (!verifySameOrigin(request)) {
    return apiError('CSRF_FORBIDDEN', 'Invalid request origin', 403, requestId);
  }

  const auth = await authenticateRequest();
  if (!auth.ok) {
    return apiError(auth.code, auth.message, auth.status, requestId);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError('INVALID_JSON', 'Request body must be valid JSON', 400, requestId);
  }

  const parsed = grantConsentSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid consent purpose', 400, requestId);
  }

  const patientId = await resolveOwnOrTargetPatientId(auth.actor.userId, parsed.data.patientId);
  if (!patientId) {
    return apiError('PATIENT_NOT_FOUND', 'Patient record not found', 404, requestId);
  }

  const access = await resolveAuthorizedPatient(auth.actor, patientId);
  if (!access.ok) {
    return apiError(access.code, access.message, access.status, requestId);
  }
  if (auth.actor.role !== 'patient') {
    return apiError('FORBIDDEN', 'Only the patient may grant or revoke their consent', 403, requestId);
  }

  const admin = createAdminSupabaseClient();
  const { data: existing } = await admin
    .schema('core')
    .from('consents')
    .select('id, granted_at')
    .eq('patient_id', patientId)
    .eq('purpose', parsed.data.purpose)
    .is('revoked_at', null)
    .maybeSingle();

  if (existing) {
    return NextResponse.json({
      id: existing.id,
      patientId,
      purpose: parsed.data.purpose,
      granted: true,
      grantedAt: existing.granted_at,
    });
  }

  const { data: inserted, error } = await admin
    .schema('core')
    .from('consents')
    .insert({
      patient_id: patientId,
      purpose: parsed.data.purpose,
    })
    .select('id, granted_at')
    .single();

  if (error || !inserted) {
    return apiError('DB_ERROR', 'Unable to grant consent', 500, requestId);
  }

  await writeAuditLog({
    actorId: auth.actor.userId,
    action: `consent.granted.${parsed.data.purpose}`,
    entity: 'consent',
    entityId: inserted.id,
    ip: extractClientIp(request),
  });

  return NextResponse.json(
    {
      id: inserted.id,
      patientId,
      purpose: parsed.data.purpose,
      granted: true,
      grantedAt: inserted.granted_at,
    },
    { status: 201 }
  );
}

export async function DELETE(request: Request) {
  const requestId = createRequestId();
  if (!verifySameOrigin(request)) {
    return apiError('CSRF_FORBIDDEN', 'Invalid request origin', 403, requestId);
  }

  const auth = await authenticateRequest();
  if (!auth.ok) {
    return apiError(auth.code, auth.message, auth.status, requestId);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError('INVALID_JSON', 'Request body must be valid JSON', 400, requestId);
  }

  const parsed = revokeConsentSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid consent purpose', 400, requestId);
  }

  const patientId = await resolveOwnOrTargetPatientId(auth.actor.userId, parsed.data.patientId);
  if (!patientId) {
    return apiError('PATIENT_NOT_FOUND', 'Patient record not found', 404, requestId);
  }

  const access = await resolveAuthorizedPatient(auth.actor, patientId);
  if (!access.ok) {
    return apiError(access.code, access.message, access.status, requestId);
  }
  if (auth.actor.role !== 'patient') {
    return apiError('FORBIDDEN', 'Only the patient may revoke consent', 403, requestId);
  }

  const admin = createAdminSupabaseClient();
  const revokedAt = new Date().toISOString();
  const { data: revoked } = await admin
    .schema('core')
    .from('consents')
    .update({ revoked_at: revokedAt })
    .eq('patient_id', patientId)
    .eq('purpose', parsed.data.purpose)
    .is('revoked_at', null)
    .select('id');

  await writeAuditLog({
    actorId: auth.actor.userId,
    action: `consent.revoked.${parsed.data.purpose}`,
    entity: 'consent',
    entityId: revoked?.[0]?.id ?? null,
    ip: extractClientIp(request),
  });

  return NextResponse.json({
    patientId,
    purpose: parsed.data.purpose,
    granted: false,
    revokedAt,
  });
}
