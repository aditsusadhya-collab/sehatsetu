import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  ALLERGY_CHECK_DISCLAIMER,
  findAllergyMatches,
  formatAllergyWarningText,
  formatUnverifiedAllergyNoticeText,
} from '@/lib/clinical/allergy-check';

const VILLAGE_ID = '11111111-1111-4111-8111-111111111111';
const PATIENT_ID = '22222222-2222-4222-8222-222222222222';
const MED_SAFE_ID = 'aaaa1111-1111-4111-8111-111111111111';
const MED_ALLERGY_ID = 'aaaa2222-2222-4222-8222-222222222222';

const db = {
  actor: {
    authId: 'auth-doc-1',
    userId: 'user-doc-1',
    role: 'doctor' as 'doctor' | 'patient' | 'pharmacist',
    status: 'active' as const,
    fullName: 'Dr. Arvind Mishra',
    language: 'en' as 'en' | 'hi',
    villageIds: [VILLAGE_ID],
    staffVerifiedAt: '2026-12-01T00:00:00Z' as string | null,
    aal: 'aal2' as const,
  },
  villages: [{ id: VILLAGE_ID, name: 'Rampur Kalan', district: 'Barabanki', state: 'UP' }],
  patients: [
    {
      id: PATIENT_ID,
      user_id: 'user-pat-1',
      village_id: VILLAGE_ID,
      full_name: 'Meera Kumari',
      phone: '+919000000011',
      dob: '1978-04-12',
      sex: 'female',
      blood_group: 'B+',
      emergency_contact: null,
      qr_token_hash: null,
      created_at: '2026-12-01T00:00:00Z',
    },
  ],
  medicines: [
    { id: MED_SAFE_ID, generic_name: 'Metformin', strength: '500 mg', form: 'tablet' },
    { id: MED_ALLERGY_ID, generic_name: 'Amoxicillin', strength: '500 mg', form: 'capsule' },
  ],
  allergies: [
    {
      id: 'allergy-1',
      patient_id: PATIENT_ID,
      substance: 'Amoxicillin',
      severity: 'severe',
      verified_by: 'user-doc-1' as string | null,
      deleted_at: null,
      created_at: '2026-12-01T00:00:00Z',
    },
  ],
  doctorVisits: [] as Array<Record<string, unknown>>,
  encounters: [] as Array<Record<string, unknown>>,
  prescriptions: [] as Array<Record<string, unknown>>,
  prescriptionItems: [] as Array<Record<string, unknown>>,
  doseLogs: [] as Array<Record<string, unknown>>,
  thresholds: [
    {
      id: 'th-def-1',
      patient_id: null,
      type: 'bp_systolic',
      urgent_low: null,
      urgent_high: 180,
      watch_low: null,
      watch_high: null,
      deleted_at: null,
    },
  ] as Array<Record<string, unknown>>,
  outbox: [] as Array<Record<string, unknown>>,
  auditLog: [] as Array<Record<string, unknown>>,
};

vi.mock('@/lib/auth', () => ({
  authenticateRequest: vi.fn(async () => ({ ok: true, actor: db.actor })),
  hasAllowedRole: vi.fn((actor: { role: string }, roles: string[]) => roles.includes(actor.role)),
  checkIdempotency: vi.fn(async () => null),
  storeIdempotency: vi.fn(async () => undefined),
}));

vi.mock('@/lib/audit', () => ({
  writeAuditLog: vi.fn(async (entry: Record<string, unknown>) => {
    db.auditLog.push(entry);
  }),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminSupabaseClient: vi.fn(() => ({
    schema: (schemaName: string) => ({
      rpc: async (fnName: string, args: Record<string, unknown>) => {
        if (fnName === 'record_encounter') {
          const enc = {
            id: 'eeee1111-1111-4111-8111-111111111111',
            patient_id: args.p_patient_id,
            doctor_id: args.p_doctor_id,
            visit_id: args.p_visit_id,
            complaints: args.p_complaints,
            diagnosis: args.p_diagnosis,
            notes: args.p_notes,
            follow_up_on: args.p_follow_up_on,
            deleted_at: null,
            created_at: '2026-12-09T10:00:00Z',
          };
          db.encounters.push(enc);
          return {
            data: [
              {
                encounter_id: enc.id,
                patient_id: enc.patient_id,
                doctor_id: enc.doctor_id,
                visit_id: enc.visit_id,
                diagnosis: enc.diagnosis,
                follow_up_on: enc.follow_up_on,
                created_at: enc.created_at,
              },
            ],
            error: null,
          };
        }
        if (fnName === 'issue_prescription') {
          const rxId = 'rrrr1111-1111-4111-8111-111111111111';
          db.prescriptions.push({
            id: rxId,
            encounter_id: args.p_encounter_id,
            patient_id: args.p_patient_id,
            status: 'active',
            deleted_at: null,
            created_at: '2026-12-09T10:01:00Z',
          });
          const items = args.p_items as Array<{
            medicineId: string;
            dose: string;
            timesPerDay: number;
            unitsPerDose: number;
            startDate: string;
            endDate: string;
            instructions: string;
          }>;
          let doseCount = 0;
          for (const it of items) {
            const itemId = `item-${db.prescriptionItems.length + 1}`;
            db.prescriptionItems.push({
              id: itemId,
              prescription_id: rxId,
              medicine_id: it.medicineId,
              dose: it.dose,
              times_per_day: it.timesPerDay,
              units_per_dose: it.unitsPerDose,
              start_date: it.startDate,
              end_date: it.endDate,
              instructions: it.instructions,
              deleted_at: null,
            });
            doseCount += it.timesPerDay * 2;
          }
          db.outbox.push({ event_type: 'reminders.schedule' }, { event_type: 'forecast.refresh' });
          return {
            data: [
              {
                prescription_id: rxId,
                encounter_id: args.p_encounter_id,
                patient_id: args.p_patient_id,
                item_count: items.length,
                dose_log_count: doseCount,
              },
            ],
            error: null,
          };
        }
        if (fnName === 'upsert_patient_threshold') {
          const row = {
            id: 'th-custom-1',
            patient_id: args.p_patient_id,
            type: args.p_type,
            urgent_low: args.p_urgent_low,
            urgent_high: args.p_urgent_high,
            watch_low: args.p_watch_low,
            watch_high: args.p_watch_high,
            deleted_at: null,
          };
          db.thresholds.push(row);
          return { data: [row], error: null };
        }
        return { data: null, error: null };
      },
      from: (table: string) => {
        const filters: Array<(row: Record<string, unknown>) => boolean> = [];
        const applyFilters = (rows: Array<Record<string, unknown>>) =>
          rows.filter((r) => filters.every((fn) => fn(r)));

        const builder = {
          select: () => builder,
          eq: (col: string, val: unknown) => {
            filters.push((r) => r[col] === val);
            return builder;
          },
          neq: (col: string, val: unknown) => {
            filters.push((r) => r[col] !== val);
            return builder;
          },
          in: (col: string, vals: unknown[]) => {
            filters.push((r) => vals.includes(r[col]));
            return builder;
          },
          gte: () => builder,
          is: (col: string, val: unknown) => {
            filters.push((r) => (r[col] ?? null) === val);
            return builder;
          },
          order: () => builder,
          limit: () => builder,
          range: () => builder,
          then: (resolve: (res: { data: unknown; count: number; error: null }) => void) => {
            const rows = applyFilters(getTable(schemaName, table));
            resolve({ data: rows, count: rows.length, error: null });
          },
          maybeSingle: async () => {
            const rows = applyFilters(getTable(schemaName, table));
            return { data: rows[0] ?? null, error: null };
          },
          insert: (row: Record<string, unknown>) => {
            const created = {
              id: `visit-${db.doctorVisits.length + 1}`,
              created_at: '2026-12-09T09:00:00Z',
              deleted_at: null,
              ...row,
            };
            getTable(schemaName, table).push(created);
            return {
              select: () => ({
                single: async () => ({ data: created, error: null }),
              }),
            };
          },
        };
        return builder;
      },
    }),
  })),
}));

function getTable(schema: string, table: string): Array<Record<string, unknown>> {
  if (schema === 'core' && table === 'villages') return db.villages;
  if (schema === 'core' && table === 'patients') return db.patients;
  if (schema === 'pharmacy' && table === 'medicines') return db.medicines;
  if (schema === 'clinical' && table === 'allergies') return db.allergies;
  if (schema === 'clinical' && table === 'doctor_visits') return db.doctorVisits;
  if (schema === 'clinical' && table === 'encounters') return db.encounters;
  if (schema === 'clinical' && table === 'prescriptions') return db.prescriptions;
  if (schema === 'clinical' && table === 'prescription_items') return db.prescriptionItems;
  if (schema === 'clinical' && table === 'thresholds') return db.thresholds;
  return [];
}

import { GET as getDoctorQueue } from '@/app/api/v1/doctor/queue/route';
import { POST as createDoctorVisit } from '@/app/api/v1/doctor-visits/route';
import { POST as createEncounter } from '@/app/api/v1/encounters/route';
import { POST as createPrescription } from '@/app/api/v1/prescriptions/route';
import { PUT as putThresholds } from '@/app/api/v1/patients/[id]/thresholds/route';
import { GET as getPatientSummary } from '@/app/api/v1/patients/[id]/summary/route';
import { GET as getPatientTimeline } from '@/app/api/v1/patients/[id]/timeline/route';

describe('Allergy warning logic', () => {
  it('separates verified matches from unverified matches across verified-only, unverified-only, both, and neither', () => {
    // Verified only
    const verifiedOnly = findAllergyMatches(
      [{ medicineId: MED_ALLERGY_ID, genericName: 'Amoxicillin' }],
      [{ substance: 'Amoxicillin', severity: 'severe', verifiedBy: 'doc-1' }]
    );
    expect(verifiedOnly.verified).toHaveLength(1);
    expect(verifiedOnly.verified[0]?.allergySubstance).toBe('Amoxicillin');
    expect(verifiedOnly.unverified).toHaveLength(0);

    // Unverified only (direct match + soft notice text in EN and HI)
    const unverifiedOnly = findAllergyMatches(
      [{ medicineId: MED_SAFE_ID, genericName: 'Metformin' }],
      [{ substance: 'Metformin', severity: 'mild', verifiedBy: null }]
    );
    expect(unverifiedOnly.verified).toHaveLength(0);
    expect(unverifiedOnly.unverified).toHaveLength(1);
    expect(formatUnverifiedAllergyNoticeText(unverifiedOnly.unverified[0]!, 'en')).toContain(
      'Patient-reported, not verified'
    );
    expect(formatUnverifiedAllergyNoticeText(unverifiedOnly.unverified[0]!, 'hi')).toContain(
      'मरीज़ द्वारा बताई गई, सत्यापित नहीं'
    );

    // Both verified and unverified (including class match on unverified)
    const both = findAllergyMatches(
      [
        { medicineId: MED_ALLERGY_ID, genericName: 'Amoxicillin' },
        { medicineId: 'm-ibu', genericName: 'Ibuprofen' },
      ],
      [
        { substance: 'Amoxicillin', severity: 'severe', verifiedBy: 'doc-1' },
        { substance: 'NSAID', severity: 'moderate', verifiedBy: null },
      ]
    );
    expect(both.verified).toHaveLength(1);
    expect(both.verified[0]?.genericName).toBe('Amoxicillin');
    expect(both.unverified).toHaveLength(1);
    expect(both.unverified[0]?.genericName).toBe('Ibuprofen');
    expect(both.unverified[0]?.matchedClass).toBe('NSAIDs');

    // Neither
    const neither = findAllergyMatches(
      [{ medicineId: MED_SAFE_ID, genericName: 'Metformin' }],
      [{ substance: 'Penicillin', severity: 'severe', verifiedBy: 'doc-1' }]
    );
    expect(neither.verified).toHaveLength(0);
    expect(neither.unverified).toHaveLength(0);
  });

  it('matches class allergies (penicillin, macrolide, NSAID, sulfa antibiotics) while excluding paracetamol and glimepiride', () => {
    // 1. Penicillin -> Amoxicillin
    const penMatch = findAllergyMatches(
      [{ medicineId: 'm-amox', genericName: 'Amoxicillin' }],
      [{ substance: 'Penicillin', severity: 'severe', verifiedBy: 'doc-1' }]
    );
    expect(penMatch.verified).toHaveLength(1);
    expect(penMatch.verified[0]?.matchType).toBe('class');
    expect(penMatch.verified[0]?.matchedClass).toBe('Penicillins');
    expect(formatAllergyWarningText(penMatch.verified[0]!)).toContain(
      'Amoxicillin (Penicillins class)'
    );

    // 2. Macrolide -> Azithromycin
    const macMatch = findAllergyMatches(
      [{ medicineId: 'm-azith', genericName: 'Azithromycin' }],
      [{ substance: 'macrolide', severity: 'moderate', verifiedBy: 'doc-1' }]
    );
    expect(macMatch.verified).toHaveLength(1);
    expect(macMatch.verified[0]?.matchedClass).toBe('Macrolides');

    // 3. NSAID -> Ibuprofen only, NOT Paracetamol
    const nsaidMatches = findAllergyMatches(
      [
        { medicineId: 'm-ibu', genericName: 'Ibuprofen' },
        { medicineId: 'm-pcm', genericName: 'Paracetamol' },
      ],
      [{ substance: 'NSAID', severity: 'moderate', verifiedBy: 'doc-1' }]
    );
    expect(nsaidMatches.verified).toHaveLength(1);
    expect(nsaidMatches.verified[0]?.genericName).toBe('Ibuprofen');
    expect(nsaidMatches.verified[0]?.matchedClass).toBe('NSAIDs');

    // 4. Sulfa -> Co-trimoxazole only, NOT Glimepiride (non-antibiotic sulfonylurea)
    const sulfaMatches = findAllergyMatches(
      [
        { medicineId: 'm-cotrim', genericName: 'Co-trimoxazole' },
        { medicineId: 'm-glim', genericName: 'Glimepiride' },
      ],
      [{ substance: 'sulfa', severity: 'severe', verifiedBy: 'doc-1' }]
    );
    expect(sulfaMatches.verified).toHaveLength(1);
    expect(sulfaMatches.verified[0]?.genericName).toBe('Co-trimoxazole');
    expect(sulfaMatches.verified[0]?.matchedClass).toBe('Sulfonamide antibiotics');

    // 5. Unknown drug -> no flag
    const unknownMatches = findAllergyMatches(
      [{ medicineId: 'm-unk', genericName: 'Unknown Herbal Tonic' }],
      [{ substance: 'Penicillin', severity: 'severe', verifiedBy: 'doc-1' }]
    );
    expect(unknownMatches.verified).toHaveLength(0);
    expect(unknownMatches.unverified).toHaveLength(0);

    // 6. Case, punctuation, spacing, and Hindi variants (including unverified class match)
    const variantMatches = findAllergyMatches(
      [
        { medicineId: 'm-amox', genericName: 'AMOXICILLIN' },
        { medicineId: 'm-cotrim', genericName: 'cotrimoxazole' },
        { medicineId: 'm-ibu', genericName: '  ibuprofen  ' },
      ],
      [
        { substance: '  पेनिसिलिन  ', severity: 'severe', verifiedBy: null },
        { substance: '  SULFA   DRUGS ', severity: 'severe', verifiedBy: 'doc-1' },
        { substance: 'N.S.A.I.D.s', severity: 'mild', verifiedBy: 'doc-1' },
      ]
    );
    expect(variantMatches.unverified).toHaveLength(1);
    expect(variantMatches.unverified[0]?.matchedClass).toBe('Penicillins');
    expect(variantMatches.verified).toHaveLength(2);
  });

  it('never blocks prescription for patient-reported unverified allergy notices', async () => {
    const origVerifiedBy = db.allergies[0]!.verified_by;
    const origSubstance = db.allergies[0]!.substance;
    db.allergies[0]!.verified_by = null;
    db.allergies[0]!.substance = 'Penicillin';
    db.encounters.push({
      id: 'eeee3333-3333-4333-8333-333333333333',
      patient_id: PATIENT_ID,
      doctor_id: db.actor.userId,
      deleted_at: null,
    });
    try {
      const res = await createPrescription(
        new Request('http://localhost:3000/api/v1/prescriptions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            encounterId: 'eeee3333-3333-4333-8333-333333333333',
            patientId: PATIENT_ID,
            acknowledgeAllergyWarning: false,
            items: [
              {
                medicineId: MED_ALLERGY_ID,
                dose: '500 mg',
                timesPerDay: 2,
                unitsPerDose: 1,
                startDate: '2026-12-10',
                endDate: '2026-12-15',
                instructions: 'After meals',
              },
            ],
          }),
        })
      );
      expect(res.status).toBe(201);
      const json = await res.json();
      expect(json.allergyWarningsAcknowledged).toBe(0);
      expect(json.unverifiedAllergyNotices).toBe(1);
    } finally {
      db.allergies[0]!.verified_by = origVerifiedBy;
      db.allergies[0]!.substance = origSubstance;
      db.encounters.length = 0;
      db.prescriptions.length = 0;
      db.prescriptionItems.length = 0;
    }
  });

  it('blocks Amoxicillin prescription via API when patient has Penicillin class allergy', async () => {
    const origSubstance = db.allergies[0]!.substance;
    db.allergies[0]!.substance = 'Penicillin';
    db.encounters.push({
      id: 'eeee2222-2222-4222-8222-222222222222',
      patient_id: PATIENT_ID,
      doctor_id: db.actor.userId,
      deleted_at: null,
    });
    try {
      const res = await createPrescription(
        new Request('http://localhost:3000/api/v1/prescriptions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            encounterId: 'eeee2222-2222-4222-8222-222222222222',
            patientId: PATIENT_ID,
            acknowledgeAllergyWarning: false,
            items: [
              {
                medicineId: MED_ALLERGY_ID,
                dose: '500 mg',
                timesPerDay: 2,
                unitsPerDose: 1,
                startDate: '2026-12-10',
                endDate: '2026-12-15',
                instructions: 'After meals',
              },
            ],
          }),
        })
      );
      expect(res.status).toBe(409);
      const json = await res.json();
      expect(json.code).toBe('ALLERGY_WARNING');
      expect(json.message).toContain('Amoxicillin (Penicillins class)');
      expect(json.message).toContain(ALLERGY_CHECK_DISCLAIMER);
    } finally {
      db.allergies[0]!.substance = origSubstance;
      db.encounters.length = 0;
    }
  });
});

describe('Phase 3 Gate: doctor completes visit with allergy check and patient sees it', () => {
  beforeEach(() => {
    db.doctorVisits.length = 0;
    db.encounters.length = 0;
    db.prescriptions.length = 0;
    db.prescriptionItems.length = 0;
    db.outbox.length = 0;
    db.auditLog.length = 0;
    db.actor = {
      authId: 'auth-doc-1',
      userId: 'user-doc-1',
      role: 'doctor',
      status: 'active',
      fullName: 'Dr. Arvind Mishra',
      language: 'en',
      villageIds: [VILLAGE_ID],
      staffVerifiedAt: '2026-12-01T00:00:00Z',
      aal: 'aal2',
    };
  });

  it('blocks pharmacist from doctor queue & encounters', async () => {
    db.actor.role = 'pharmacist';
    const qRes = await getDoctorQueue(new Request('http://localhost:3000/api/v1/doctor/queue'));
    expect(qRes.status).toBe(403);

    const eRes = await createEncounter(
      new Request('http://localhost:3000/api/v1/encounters', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patientId: PATIENT_ID,
          complaints: 'Fever',
          diagnosis: 'Viral',
        }),
      })
    );
    expect(eRes.status).toBe(403);
  });

  it('completes doctor visit, warns on allergy, issues safe Rx, and displays to patient', async () => {
    // 1. Doctor schedules village visit
    const visitRes = await createDoctorVisit(
      new Request('http://localhost:3000/api/v1/doctor-visits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          villageId: VILLAGE_ID,
          date: '2026-12-10',
          status: 'scheduled',
        }),
      })
    );
    expect(visitRes.status).toBe(201);

    // 2. Doctor checks visit queue
    const queueRes = await getDoctorQueue(new Request('http://localhost:3000/api/v1/doctor/queue'));
    expect(queueRes.status).toBe(200);
    const queueJson = await queueRes.json();
    expect(queueJson.items[0]?.patientId).toBe(PATIENT_ID);

    // 3. Doctor records encounter
    const encRes = await createEncounter(
      new Request('http://localhost:3000/api/v1/encounters', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patientId: PATIENT_ID,
          complaints: 'Elevated fasting glucose',
          diagnosis: 'Type 2 Diabetes',
          notes: 'Follow up in 15 days',
          followUpOn: '2026-12-25',
        }),
      })
    );
    expect(encRes.status).toBe(201);
    const encJson = await encRes.json();

    // 4. Attempting to prescribe Amoxicillin triggers 409 ALLERGY_WARNING
    const blockedRx = await createPrescription(
      new Request('http://localhost:3000/api/v1/prescriptions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          encounterId: encJson.encounterId,
          patientId: PATIENT_ID,
          items: [
            {
              medicineId: MED_ALLERGY_ID,
              dose: '500 mg',
              timesPerDay: 2,
              unitsPerDose: 1,
              startDate: '2026-12-09',
              endDate: '2026-12-14',
              instructions: 'After meals',
            },
          ],
        }),
      })
    );
    expect(blockedRx.status).toBe(409);
    const blockedJson = await blockedRx.json();
    expect(blockedJson.code).toBe('ALLERGY_WARNING');

    // 5. Doctor prescribes Metformin (safe) -> 201 + outbox reminders/forecast
    const okRx = await createPrescription(
      new Request('http://localhost:3000/api/v1/prescriptions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          encounterId: encJson.encounterId,
          patientId: PATIENT_ID,
          items: [
            {
              medicineId: MED_SAFE_ID,
              dose: '500 mg',
              timesPerDay: 2,
              unitsPerDose: 1,
              startDate: '2026-12-09',
              endDate: '2026-12-23',
              instructions: 'With breakfast and dinner',
            },
          ],
        }),
      })
    );
    expect(okRx.status).toBe(201);
    const okRxJson = await okRx.json();
    expect(okRxJson.itemCount).toBe(1);
    expect(db.outbox.some((o) => o.event_type === 'reminders.schedule')).toBe(true);
    expect(db.outbox.some((o) => o.event_type === 'forecast.refresh')).toBe(true);

    // 6. Doctor customizes patient BP threshold
    const thRes = await putThresholds(
      new Request(`http://localhost:3000/api/v1/patients/${PATIENT_ID}/thresholds`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          thresholds: [
            {
              type: 'bp_systolic',
              urgentLow: null,
              urgentHigh: 170,
              watchLow: null,
              watchHigh: 150,
            },
          ],
        }),
      }),
      { params: Promise.resolve({ id: PATIENT_ID }) }
    );
    expect(thRes.status).toBe(200);

    // 7. Patient views summary and timeline and sees the completed encounter + prescription
    db.actor = {
      authId: 'auth-pat-1',
      userId: 'user-pat-1',
      role: 'patient',
      status: 'active',
      fullName: 'Meera Kumari',
      language: 'hi',
      villageIds: [],
      staffVerifiedAt: null,
      aal: 'aal1' as unknown as 'aal2',
    };

    const sumRes = await getPatientSummary(
      new Request(`http://localhost:3000/api/v1/patients/${PATIENT_ID}/summary`),
      { params: Promise.resolve({ id: PATIENT_ID }) }
    );
    expect(sumRes.status).toBe(200);
    const sumJson = await sumRes.json();
    expect(sumJson.encounters[0]?.diagnosis).toBe('Type 2 Diabetes');
    expect(sumJson.prescriptions[0]?.items[0]?.genericName).toBe('Metformin');

    const tlRes = await getPatientTimeline(
      new Request(`http://localhost:3000/api/v1/patients/${PATIENT_ID}/timeline`),
      { params: Promise.resolve({ id: PATIENT_ID }) }
    );
    expect(tlRes.status).toBe(200);
    const tlJson = await tlRes.json();
    expect(tlJson.items.some((i: { kind: string }) => i.kind === 'encounter')).toBe(true);
    expect(tlJson.items.some((i: { kind: string }) => i.kind === 'prescription')).toBe(true);
  });
});
