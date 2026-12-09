import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  canTransitionReferral,
  isReferralOverdue,
  validateReferralClose,
} from '@/lib/clinical/referrals';

const VILLAGE_ID = '11111111-1111-4111-8111-111111111111';
const PATIENT_ID = '22222222-2222-4222-8222-222222222222';
const VISIT_ID = '33333333-3333-4333-8333-333333333333';

const db = {
  actor: {
    authId: 'auth-pat-1',
    userId: 'user-pat-1',
    role: 'patient' as 'patient' | 'doctor' | 'health_worker',
    status: 'active' as const,
    fullName: 'Meera Kumari',
    language: 'hi' as 'en' | 'hi',
    villageIds: [] as string[],
    staffVerifiedAt: null as string | null,
    aal: 'aal2' as const,
  },
  villages: [{ id: VILLAGE_ID, name: 'Rampur Kalan' }],
  patients: [
    {
      id: PATIENT_ID,
      user_id: 'user-pat-1',
      village_id: VILLAGE_ID,
      full_name: 'Meera Kumari',
    },
  ],
  doctorVisits: [
    {
      id: VISIT_ID,
      village_id: VILLAGE_ID,
      doctor_id: 'user-doc-1',
      date: '2099-01-15',
      status: 'scheduled',
      deleted_at: null,
    },
  ],
  appointments: [] as Array<Record<string, unknown>>,
  referrals: [] as Array<Record<string, unknown>>,
  referralEvents: [] as Array<Record<string, unknown>>,
  alerts: [] as Array<Record<string, unknown>>,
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
        if (fnName === 'book_appointment') {
          const taken = db.appointments.some(
            (a) =>
              a.visit_id === args.p_visit_id &&
              a.slot === args.p_slot &&
              (a.status === 'booked' || a.status === 'checked_in')
          );
          if (taken) return { data: null, error: { code: '23505' } };
          const row = {
            id: `appt-${db.appointments.length + 1}`,
            appointment_id: `appt-${db.appointments.length + 1}`,
            patient_id: args.p_patient_id,
            doctor_id: 'user-doc-1',
            visit_id: args.p_visit_id,
            slot: args.p_slot,
            status: 'booked',
            deleted_at: null,
          };
          db.appointments.push(row);
          return { data: [row], error: null };
        }
        if (fnName === 'create_referral') {
          const refId = '44441111-1111-4111-8111-111111111111';
          const refRow = {
            id: refId,
            patient_id: args.p_patient_id,
            from_doctor_id: args.p_from_doctor_id,
            facility: args.p_facility,
            speciality: args.p_speciality,
            urgency: args.p_urgency,
            due_by: args.p_due_by,
            status: 'created',
            outcome_note: null,
            deleted_at: null,
            created_at: '2026-12-01T10:00:00Z',
          };
          db.referrals.push(refRow);
          db.referralEvents.push({
            id: `ev-${db.referralEvents.length + 1}`,
            referral_id: refId,
            from_status: null,
            to_status: 'created',
            note: args.p_note || null,
            deleted_at: null,
            created_at: '2026-12-01T10:00:00Z',
          });
          return {
            data: [
              {
                referral_id: refId,
                patient_id: args.p_patient_id,
                status: 'created',
                due_by: args.p_due_by,
              },
            ],
            error: null,
          };
        }
        if (fnName === 'flag_overdue_referrals') {
          const today = new Date().toISOString().slice(0, 10);
          let count = 0;
          for (const r of db.referrals) {
            if (
              (r.status === 'created' || r.status === 'booked') &&
              (r.due_by as string) < today
            ) {
              const prev = r.status;
              r.status = 'missed';
              db.referralEvents.push({
                id: `ev-${db.referralEvents.length + 1}`,
                referral_id: r.id,
                from_status: prev,
                to_status: 'missed',
                note: 'Automatically marked missed after due date passed',
                deleted_at: null,
                created_at: new Date().toISOString(),
              });
              db.alerts.push({
                id: `alert-${db.alerts.length + 1}`,
                patient_id: r.patient_id,
                severity: 'watch',
                reason: `Missed overdue referral: ${r.speciality} at ${r.facility}`,
                source_id: r.id,
                status: 'open',
              });
              count += 1;
            }
          }
          return { data: count, error: null };
        }
        if (fnName === 'transition_referral_status') {
          const r = db.referrals.find((x) => x.id === args.p_referral_id);
          if (!r) return { data: null, error: { code: 'P0002' } };
          const prev = r.status;
          r.status = args.p_to_status;
          if (args.p_outcome_note) r.outcome_note = args.p_outcome_note;
          db.referralEvents.push({
            id: `ev-${db.referralEvents.length + 1}`,
            referral_id: r.id,
            from_status: prev,
            to_status: args.p_to_status,
            note: args.p_note,
            deleted_at: null,
            created_at: new Date().toISOString(),
          });
          return {
            data: [
              {
                referral_id: r.id,
                patient_id: r.patient_id,
                from_status: prev,
                to_status: args.p_to_status,
                outcome_note: r.outcome_note,
              },
            ],
            error: null,
          };
        }
        if (fnName === 'mark_orphan_pending_documents') {
          return { data: [], error: null };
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
          in: (col: string, vals: unknown[]) => {
            filters.push((r) => vals.includes(r[col]));
            return builder;
          },
          gte: (col: string, val: string) => {
            filters.push((r) => String(r[col]) >= val);
            return builder;
          },
          lte: () => builder,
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
        };
        return builder;
      },
    }),
  })),
}));

function getTable(schema: string, table: string): Array<Record<string, unknown>> {
  if (schema === 'core' && table === 'villages') return db.villages;
  if (schema === 'core' && table === 'patients') return db.patients;
  if (schema === 'clinical' && table === 'doctor_visits') return db.doctorVisits;
  if (schema === 'clinical' && table === 'appointments') return db.appointments;
  if (schema === 'clinical' && table === 'referrals') return db.referrals;
  if (schema === 'clinical' && table === 'referral_events') return db.referralEvents;
  if (schema === 'ops' && table === 'outbox') return db.outbox;
  return [];
}

import { GET as getSlots } from '@/app/api/v1/slots/route';
import { POST as bookAppointment } from '@/app/api/v1/appointments/route';
import { GET as getReferrals, POST as createReferral } from '@/app/api/v1/referrals/route';
import { PATCH as updateReferralStatus } from '@/app/api/v1/referrals/[id]/status/route';
import { processOutboxBatch } from '@/lib/outbox';

describe('Referral state machine & outcome note enforcement', () => {
  it('enforces valid referral transitions and requires outcome note to close', () => {
    expect(canTransitionReferral('created', 'booked')).toBe(true);
    expect(canTransitionReferral('booked', 'visited')).toBe(true);
    expect(canTransitionReferral('visited', 'report_received')).toBe(true);
    expect(canTransitionReferral('report_received', 'closed')).toBe(true);
    expect(canTransitionReferral('missed', 'closed')).toBe(true);
    expect(canTransitionReferral('closed', 'booked')).toBe(false);
    expect(canTransitionReferral('created', 'report_received')).toBe(false);

    expect(validateReferralClose('closed', '')).toEqual({
      ok: false,
      message: 'A referral cannot close without an outcome note',
    });
    expect(validateReferralClose('closed', 'Seen by cardiologist')).toEqual({ ok: true });
    expect(isReferralOverdue('2020-01-01', 'created', '2026-12-09')).toBe(true);
    expect(isReferralOverdue('2020-01-01', 'closed', '2026-12-09')).toBe(false);
  });
});

describe('Phase 5 Gate: missed referral appears in health worker tasks & appointments book cleanly', () => {
  beforeEach(() => {
    db.appointments.length = 0;
    db.referrals.length = 0;
    db.referralEvents.length = 0;
    db.alerts.length = 0;
    db.outbox.length = 0;
    db.auditLog.length = 0;
  });

  it('books an available slot and blocks double booking', async () => {
    db.actor = {
      authId: 'auth-pat-1',
      userId: 'user-pat-1',
      role: 'patient',
      status: 'active',
      fullName: 'Meera Kumari',
      language: 'hi',
      villageIds: [],
      staffVerifiedAt: null,
      aal: 'aal2',
    };

    const slotsRes = await getSlots(new Request('http://localhost:3000/api/v1/slots'));
    expect(slotsRes.status).toBe(200);
    const slotsJson = await slotsRes.json();
    expect(slotsJson.items.length).toBeGreaterThan(0);

    const firstSlot = slotsJson.items[0]!;
    const book1 = await bookAppointment(
      new Request('http://localhost:3000/api/v1/appointments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visitId: firstSlot.visitId, slot: firstSlot.slot }),
      })
    );
    expect(book1.status).toBe(201);

    const book2 = await bookAppointment(
      new Request('http://localhost:3000/api/v1/appointments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visitId: firstSlot.visitId, slot: firstSlot.slot }),
      })
    );
    expect(book2.status).toBe(409);
  });

  it('flags overdue referral as missed, shows it in health worker tasks, and enforces outcome note on close', async () => {
    // 1. Doctor creates a referral whose due_by has passed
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

    const createRes = await createReferral(
      new Request('http://localhost:3000/api/v1/referrals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patientId: PATIENT_ID,
          facility: 'District Hospital Barabanki',
          speciality: 'Cardiology',
          urgency: 'urgent',
          dueBy: '2026-12-01',
          note: 'ECG evaluation needed',
        }),
      })
    );
    expect(createRes.status).toBe(201);
    const createdJson = await createRes.json();

    // 2. Cron/outbox run flags overdue referrals as 'missed' and raises a follow-up alert
    await processOutboxBatch(5);
    expect(db.referrals[0]?.status).toBe('missed');
    expect(db.alerts).toHaveLength(1);

    // 3. Health worker fetches follow-up tasks -> missed referral appears
    db.actor = {
      authId: 'auth-hw-1',
      userId: 'user-hw-1',
      role: 'health_worker',
      status: 'active',
      fullName: 'Sunita Devi',
      language: 'hi',
      villageIds: [VILLAGE_ID],
      staffVerifiedAt: '2026-12-01T00:00:00Z',
      aal: 'aal2',
    };

    const tasksRes = await getReferrals(
      new Request('http://localhost:3000/api/v1/referrals?tasksOnly=true')
    );
    expect(tasksRes.status).toBe(200);
    const tasksJson = await tasksRes.json();
    expect(tasksJson.items).toHaveLength(1);
    expect(tasksJson.items[0]?.status).toBe('missed');
    expect(tasksJson.items[0]?.needsFollowUp).toBe(true);

    // 4. Attempting to close without outcome note is blocked
    const refId = createdJson.referralId as string;
    const badClose = await updateReferralStatus(
      new Request(`http://localhost:3000/api/v1/referrals/${refId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'closed' }),
      }),
      { params: Promise.resolve({ id: refId }) }
    );
    expect(badClose.status).toBe(400);

    // 5. Closing with an outcome note succeeds
    const okClose = await updateReferralStatus(
      new Request(`http://localhost:3000/api/v1/referrals/${refId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'closed',
          note: 'Visited hospital with family',
          outcomeNote: 'Cardiologist cleared patient; continue Amlodipine 5mg',
        }),
      }),
      { params: Promise.resolve({ id: refId }) }
    );
    expect(okClose.status).toBe(200);
    const okCloseJson = await okClose.json();
    expect(okCloseJson.toStatus).toBe('closed');
  });
});
