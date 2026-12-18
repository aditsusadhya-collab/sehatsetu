import { NextResponse } from 'next/server';
import {
  authenticateRequest,
  checkIdempotency,
  hasAllowedRole,
  storeIdempotency,
} from '@/lib/auth';
import {
  ALLERGY_CHECK_DISCLAIMER,
  findAllergyMatches,
  formatAllergyWarningText,
} from '@/lib/clinical/allergy-check';
import { createPrescriptionSchema } from '@/lib/contracts';
import { resolveAuthorizedPatient } from '@/lib/patient-access';
import { checkRateLimit, rateLimitErrorResponse } from '@/lib/rate-limit';
import { apiError, createRequestId, extractClientIp, verifySameOrigin } from '@/lib/security';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import type { Json } from '@/types/database';

export async function POST(request: Request) {
  const requestId = createRequestId();
  if (!verifySameOrigin(request)) {
    return apiError('CSRF_FORBIDDEN', 'Invalid request origin', 403, requestId);
  }

  const auth = await authenticateRequest();
  if (!auth.ok) {
    return apiError(auth.code, auth.message, auth.status, requestId);
  }
  if (!hasAllowedRole(auth.actor, ['doctor'])) {
    return apiError('FORBIDDEN', 'Only verified doctors may issue prescriptions', 403, requestId);
  }

  const rl = await checkRateLimit('ai', auth.actor.userId);
  if (!rl.allowed) {
    return rateLimitErrorResponse(rl, requestId, 'Too many prescription requests');
  }

  const routeKey = '/api/v1/prescriptions';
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

  const parsed = createPrescriptionSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message ?? 'Invalid prescription data',
      400,
      requestId
    );
  }

  const input = parsed.data;
  const access = await resolveAuthorizedPatient(auth.actor, input.patientId);
  if (!access.ok) {
    return apiError(access.code, access.message, access.status, requestId);
  }

  const admin = createAdminSupabaseClient();

  const { data: encounter } = await admin
    .schema('clinical')
    .from('encounters')
    .select('id, patient_id')
    .eq('id', input.encounterId)
    .is('deleted_at', null)
    .maybeSingle();

  if (!encounter || encounter.patient_id !== input.patientId) {
    return apiError('ENCOUNTER_NOT_FOUND', 'Encounter not found for this patient', 404, requestId);
  }

  const medicineIds = [...new Set(input.items.map((i) => i.medicineId))];
  const [medsRes, allergiesRes] = await Promise.all([
    admin
      .schema('pharmacy')
      .from('medicines')
      .select('id, generic_name')
      .in('id', medicineIds),
    admin
      .schema('clinical')
      .from('allergies')
      .select('substance, severity, verified_by')
      .eq('patient_id', input.patientId)
      .is('deleted_at', null),
  ]);

  const meds = medsRes.data ?? [];
  if (meds.length !== medicineIds.length) {
    return apiError('MEDICINE_NOT_FOUND', 'One or more medicines were not found in catalog', 400, requestId);
  }

  const allergyCheck = findAllergyMatches(
    meds.map((m) => ({ medicineId: m.id, genericName: m.generic_name })),
    (allergiesRes.data ?? []).map((a) => ({
      substance: a.substance,
      severity: a.severity,
      verifiedBy: a.verified_by,
    }))
  );

  // Hard/acknowledgement block applies ONLY to clinically verified allergies;
  // patient-reported unverified allergies never block prescribing.
  if (allergyCheck.verified.length > 0 && !input.acknowledgeAllergyWarning) {
    const summary = allergyCheck.verified.map(formatAllergyWarningText).join('; ');
    return apiError(
      'ALLERGY_WARNING',
      `Allergy warning: ${summary}. (${ALLERGY_CHECK_DISCLAIMER}.) Confirm override or choose another medicine.`,
      409,
      requestId
    );
  }

  const { data: issued, error } = await admin.schema('clinical').rpc('issue_prescription', {
    p_encounter_id: input.encounterId,
    p_patient_id: input.patientId,
    p_doctor_id: auth.actor.userId,
    p_items: input.items as unknown as Json,
    p_ip: extractClientIp(request),
  });

  if (error || !issued || issued.length === 0) {
    return apiError('DB_ERROR', 'Unable to issue prescription', 500, requestId);
  }

  const row = issued[0]!;
  const responseBody = {
    prescriptionId: row.prescription_id,
    encounterId: row.encounter_id,
    patientId: row.patient_id,
    itemCount: row.item_count,
    doseLogCount: row.dose_log_count,
    allergyWarningsAcknowledged: allergyCheck.verified.length,
    unverifiedAllergyNotices: allergyCheck.unverified.length,
  };

  await storeIdempotency(idempotencyKey, routeKey, auth.actor.userId, 201, responseBody);
  return NextResponse.json(responseBody, { status: 201 });
}
