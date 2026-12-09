import type { AuthenticatedActor } from '@/lib/auth';
import type { ConsentPurpose, Database } from '@/types/database';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

type PatientRow = Database['core']['Tables']['patients']['Row'];

export type PatientAccessResult =
  | { ok: true; patient: PatientRow }
  | { ok: false; code: string; message: string; status: number };

/**
 * Verifies that the authenticated actor is permitted to read/write the target patient's record.
 * Pharmacist and Admin are denied clinical patient record access by default.
 */
export async function resolveAuthorizedPatient(
  actor: AuthenticatedActor,
  patientId: string
): Promise<PatientAccessResult> {
  if (actor.role === 'pharmacist' || actor.role === 'admin') {
    return {
      ok: false,
      code: 'FORBIDDEN',
      message: 'This role cannot access patient clinical records',
      status: 403,
    };
  }

  const admin = createAdminSupabaseClient();
  const { data: patient, error } = await admin
    .schema('core')
    .from('patients')
    .select('*')
    .eq('id', patientId)
    .maybeSingle();

  if (error || !patient) {
    return {
      ok: false,
      code: 'PATIENT_NOT_FOUND',
      message: 'Patient not found',
      status: 404,
    };
  }

  if (actor.role === 'patient') {
    if (patient.user_id !== actor.userId) {
      return {
        ok: false,
        code: 'FORBIDDEN',
        message: 'You may only access your own patient record',
        status: 403,
      };
    }
    return { ok: true, patient };
  }

  if (actor.role === 'health_worker' || actor.role === 'doctor') {
    if (!actor.villageIds.includes(patient.village_id)) {
      return {
        ok: false,
        code: 'FORBIDDEN_VILLAGE',
        message: 'Patient belongs to a village outside your assignment',
        status: 403,
      };
    }
    return { ok: true, patient };
  }

  return {
    ok: false,
    code: 'FORBIDDEN',
    message: 'Access denied',
    status: 403,
  };
}

export async function hasActiveConsent(
  patientId: string,
  purpose: ConsentPurpose
): Promise<boolean> {
  const admin = createAdminSupabaseClient();
  const { data } = await admin
    .schema('core')
    .from('consents')
    .select('id')
    .eq('patient_id', patientId)
    .eq('purpose', purpose)
    .is('revoked_at', null)
    .limit(1)
    .maybeSingle();

  return Boolean(data);
}
