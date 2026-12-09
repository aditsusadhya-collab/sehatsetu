import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  authenticateRequest,
  checkIdempotency,
  storeIdempotency,
} from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit';
import { updatePatientSchema } from '@/lib/contracts';
import { resolveAuthorizedPatient } from '@/lib/patient-access';
import { apiError, createRequestId, extractClientIp, verifySameOrigin } from '@/lib/security';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import type { Database } from '@/types/database';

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
    return apiError('VALIDATION_ERROR', 'Invalid patient id', 400, requestId);
  }

  const access = await resolveAuthorizedPatient(auth.actor, id);
  if (!access.ok) {
    return apiError(access.code, access.message, access.status, requestId);
  }

  const admin = createAdminSupabaseClient();
  const { data: village } = await admin
    .schema('core')
    .from('villages')
    .select('id, name, district, state')
    .eq('id', access.patient.village_id)
    .maybeSingle();

  await writeAuditLog({
    actorId: auth.actor.userId,
    action: 'patient.viewed',
    entity: 'patient',
    entityId: access.patient.id,
    ip: extractClientIp(request),
  });

  const p = access.patient;
  return NextResponse.json({
    id: p.id,
    userId: p.user_id,
    villageId: p.village_id,
    village,
    fullName: p.full_name,
    phone: p.phone,
    dob: p.dob,
    sex: p.sex,
    bloodGroup: p.blood_group,
    emergencyContact: p.emergency_contact,
    hasQr: Boolean(p.qr_token_hash),
    createdAt: p.created_at,
  });
}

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

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError('VALIDATION_ERROR', 'Invalid patient id', 400, requestId);
  }

  const access = await resolveAuthorizedPatient(auth.actor, id);
  if (!access.ok) {
    return apiError(access.code, access.message, access.status, requestId);
  }

  const routeKey = `/api/v1/patients/${id}`;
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

  const parsed = updatePatientSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid patient update payload', 400, requestId);
  }

  const updates: Database['core']['Tables']['patients']['Update'] = {};
  if (parsed.data.fullName !== undefined) updates.full_name = parsed.data.fullName;
  if (parsed.data.phone !== undefined) updates.phone = parsed.data.phone;
  if (parsed.data.dob !== undefined) updates.dob = parsed.data.dob;
  if (parsed.data.sex !== undefined) updates.sex = parsed.data.sex;
  if (parsed.data.bloodGroup !== undefined) updates.blood_group = parsed.data.bloodGroup;
  if (parsed.data.emergencyContact !== undefined) updates.emergency_contact = parsed.data.emergencyContact;

  const admin = createAdminSupabaseClient();
  const { data: updated, error } = await admin
    .schema('core')
    .from('patients')
    .update(updates)
    .eq('id', id)
    .select('id, village_id, full_name, phone, dob, sex, blood_group, emergency_contact, updated_at')
    .single();

  if (error || !updated) {
    return apiError('DB_ERROR', 'Unable to update patient', 500, requestId);
  }

  await writeAuditLog({
    actorId: auth.actor.userId,
    action: 'patient.updated',
    entity: 'patient',
    entityId: id,
    ip: extractClientIp(request),
  });

  const responseBody = {
    id: updated.id,
    villageId: updated.village_id,
    fullName: updated.full_name,
    phone: updated.phone,
    dob: updated.dob,
    sex: updated.sex,
    bloodGroup: updated.blood_group,
    emergencyContact: updated.emergency_contact,
    updatedAt: updated.updated_at,
  };

  await storeIdempotency(idempotencyKey, routeKey, auth.actor.userId, 200, responseBody);
  return NextResponse.json(responseBody, { status: 200 });
}
