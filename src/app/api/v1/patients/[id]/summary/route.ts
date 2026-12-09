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
    return apiError('VALIDATION_ERROR', 'Invalid patient id', 400, requestId);
  }

  const access = await resolveAuthorizedPatient(auth.actor, id);
  if (!access.ok) {
    return apiError(access.code, access.message, access.status, requestId);
  }

  const admin = createAdminSupabaseClient();
  const since15Days = new Date(Date.now() - 15 * 24 * 60 * 60 * 1000).toISOString();

  const [
    villageRes,
    conditionsRes,
    allergiesRes,
    encountersRes,
    prescriptionsRes,
    vitals15dRes,
    checkins15dRes,
    alerts15dRes,
    medicinesRes,
  ] = await Promise.all([
    admin.schema('core').from('villages').select('id, name, district, state').eq('id', access.patient.village_id).maybeSingle(),
    admin
      .schema('clinical')
      .from('conditions')
      .select('id, name, code, status, source, verified_by, created_at')
      .eq('patient_id', id)
      .is('deleted_at', null)
      .order('created_at', { ascending: false }),
    admin
      .schema('clinical')
      .from('allergies')
      .select('id, substance, severity, verified_by, created_at')
      .eq('patient_id', id)
      .is('deleted_at', null),
    admin
      .schema('clinical')
      .from('encounters')
      .select('id, doctor_id, visit_id, complaints, diagnosis, notes, follow_up_on, created_at')
      .eq('patient_id', id)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(10),
    admin
      .schema('clinical')
      .from('prescriptions')
      .select('id, encounter_id, status, created_at')
      .eq('patient_id', id)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(10),
    admin
      .schema('clinical')
      .from('vitals')
      .select('id, type, systolic, diastolic, value, unit, measured_at')
      .eq('patient_id', id)
      .gte('measured_at', since15Days)
      .is('deleted_at', null)
      .order('measured_at', { ascending: false }),
    admin
      .schema('clinical')
      .from('checkins')
      .select('id, due_on, summary, side_effects, answers_json, status, updated_at')
      .eq('patient_id', id)
      .gte('created_at', since15Days)
      .is('deleted_at', null)
      .order('created_at', { ascending: false }),
    admin
      .schema('clinical')
      .from('alerts')
      .select('id, severity, reason, status, created_at')
      .eq('patient_id', id)
      .gte('created_at', since15Days)
      .is('deleted_at', null)
      .order('created_at', { ascending: false }),
    admin.schema('pharmacy').from('medicines').select('id, generic_name, strength, form'),
  ]);

  const rxIds = (prescriptionsRes.data ?? []).map((p) => p.id);
  const { data: rxItems } = rxIds.length
    ? await admin
        .schema('clinical')
        .from('prescription_items')
        .select('*')
        .in('prescription_id', rxIds)
        .is('deleted_at', null)
    : { data: [] };

  const medMap = new Map((medicinesRes.data ?? []).map((m) => [m.id, m]));
  const itemsByRx = new Map<string, Array<Record<string, unknown>>>();
  for (const item of rxItems ?? []) {
    const med = medMap.get(item.medicine_id);
    const list = itemsByRx.get(item.prescription_id) ?? [];
    list.push({
      id: item.id,
      medicineId: item.medicine_id,
      genericName: med?.generic_name ?? 'Medicine',
      strength: med?.strength ?? '',
      form: med?.form ?? '',
      dose: item.dose,
      timesPerDay: item.times_per_day,
      unitsPerDose: item.units_per_dose,
      startDate: item.start_date,
      endDate: item.end_date,
      instructions: item.instructions,
    });
    itemsByRx.set(item.prescription_id, list);
  }

  await writeAuditLog({
    actorId: auth.actor.userId,
    action: 'patient.summary_viewed',
    entity: 'patient',
    entityId: id,
    ip: extractClientIp(request),
  });

  const p = access.patient;
  return NextResponse.json({
    patient: {
      id: p.id,
      fullName: p.full_name,
      phone: p.phone,
      dob: p.dob,
      sex: p.sex,
      bloodGroup: p.blood_group,
      emergencyContact: p.emergency_contact,
      village: villageRes.data ?? null,
    },
    conditions: (conditionsRes.data ?? []).map((c) => ({
      id: c.id,
      name: c.name,
      code: c.code,
      status: c.status,
      source: c.source,
      verified: Boolean(c.verified_by) || c.source === 'clinician',
    })),
    allergies: (allergiesRes.data ?? []).map((a) => ({
      id: a.id,
      substance: a.substance,
      severity: a.severity,
      verifiedBy: a.verified_by,
    })),
    encounters: (encountersRes.data ?? []).map((e) => ({
      id: e.id,
      complaints: e.complaints,
      diagnosis: e.diagnosis,
      notes: e.notes,
      followUpOn: e.follow_up_on,
      createdAt: e.created_at,
    })),
    prescriptions: (prescriptionsRes.data ?? []).map((rx) => ({
      id: rx.id,
      encounterId: rx.encounter_id,
      status: rx.status,
      createdAt: rx.created_at,
      items: itemsByRx.get(rx.id) ?? [],
    })),
    sinceLastVisit15d: {
      vitals: vitals15dRes.data ?? [],
      checkins: checkins15dRes.data ?? [],
      alerts: alerts15dRes.data ?? [],
    },
  });
}
