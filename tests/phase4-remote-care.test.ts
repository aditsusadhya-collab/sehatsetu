import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  buildEffectiveThresholdMap,
  DEFAULT_URGENT_THRESHOLDS,
  DEMO_DEFAULT_VITAL_RULES,
  detectUrgentSymptoms,
  evaluateVitalAlert,
  normalizeTemperatureToCelsius,
  RECORDED_ONLY_VITAL_NOTE,
  type EffectiveThreshold,
} from '@/lib/clinical/alerts';

const VILLAGE_ID = '11111111-1111-4111-8111-111111111111';
const PATIENT_ID = '22222222-2222-4222-8222-222222222222';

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
  patients: [
    {
      id: PATIENT_ID,
      user_id: 'user-pat-1',
      village_id: VILLAGE_ID,
      full_name: 'Meera Kumari',
    },
  ],
  consents: new Set<string>(['ai_checkin_summary']),
  thresholds: [] as Array<Record<string, unknown>>,
  vitals: [] as Array<Record<string, unknown>>,
  alerts: [] as Array<Record<string, unknown>>,
  checkins: [] as Array<Record<string, unknown>>,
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
        if (fnName === 'record_vital_and_evaluate') {
          const vitalId = '77771111-1111-4111-8111-111111111111';
          db.vitals.push({
            id: vitalId,
            patient_id: args.p_patient_id,
            type: args.p_type,
            systolic: args.p_systolic,
            diastolic: args.p_diastolic,
            value: args.p_value,
            unit: args.p_unit,
            measured_at: args.p_measured_at,
          });
          let alertId: string | null = null;
          if (args.p_alert_severity) {
            alertId = '88881111-1111-4111-8111-111111111111';
            db.alerts.push({
              id: alertId,
              patient_id: args.p_patient_id,
              severity: args.p_alert_severity,
              reason: args.p_alert_reason,
              source_id: vitalId,
              status: 'open',
              acknowledged_by: null,
              acknowledged_at: null,
              resolution_note: null,
              resolved_at: null,
              escalated_at: null,
              deleted_at: null,
              created_at: new Date().toISOString(),
            });
            db.outbox.push({
              id: 'out-notify',
              event_type: 'alert.notify',
              idempotency_key: `alert.notify:${alertId}`,
              payload: { alert_id: alertId, event: 'created' },
              attempts: 0,
              status: 'pending',
              run_after: new Date(Date.now() - 1000).toISOString(),
            });
            if (args.p_alert_severity === 'urgent') {
              db.outbox.push({
                id: 'out-escalate',
                event_type: 'alert.escalate',
                idempotency_key: `alert.escalate:${alertId}`,
                payload: { alert_id: alertId },
                attempts: 0,
                status: 'pending',
                run_after: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
              });
            }
          }
          return {
            data: [
              {
                vital_id: vitalId,
                alert_id: alertId,
                alert_severity: args.p_alert_severity,
                alert_reason: args.p_alert_reason,
              },
            ],
            error: null,
          };
        }
        if (fnName === 'submit_checkin_and_evaluate') {
          const checkinId = '99991111-1111-4111-8111-111111111111';
          db.checkins.push({
            id: checkinId,
            patient_id: args.p_patient_id,
            answers_json: args.p_answers_json,
            side_effects: args.p_side_effects,
            summary: null,
            status: 'submitted',
          });
          let alertId: string | null = null;
          if (args.p_urgent_reason) {
            alertId = '88882222-2222-4222-8222-222222222222';
            db.alerts.push({
              id: alertId,
              patient_id: args.p_patient_id,
              severity: 'urgent',
              reason: args.p_urgent_reason,
              status: 'open',
              deleted_at: null,
              created_at: new Date().toISOString(),
            });
          }
          if (args.p_enqueue_summary) {
            db.outbox.push({
              id: 'out-summary',
              event_type: 'checkin.summarize',
              payload: { checkin_id: checkinId, patient_id: args.p_patient_id },
              attempts: 0,
              status: 'pending',
              run_after: new Date(Date.now() - 1000).toISOString(),
            });
          }
          return { data: [{ checkin_id: checkinId, alert_id: alertId, status: 'submitted' }], error: null };
        }
        if (fnName === 'escalate_alert_if_open') {
          const alert = db.alerts.find((a) => a.id === args.p_alert_id && a.status === 'open');
          if (alert) {
            alert.status = 'escalated';
            alert.escalated_at = new Date().toISOString();
            return { data: true, error: null };
          }
          return { data: false, error: null };
        }
        if (fnName === 'update_alert_status') {
          const alert = db.alerts.find((a) => a.id === args.p_alert_id);
          if (!alert) return { data: null, error: { code: 'P0002' } };
          alert.status = args.p_status;
          alert.acknowledged_by = args.p_actor_id;
          alert.acknowledged_at = new Date().toISOString();
          if (args.p_status === 'resolved') {
            alert.resolution_note = args.p_resolution_note;
            alert.resolved_at = new Date().toISOString();
          }
          return {
            data: [
              {
                alert_id: alert.id,
                patient_id: alert.patient_id,
                status: alert.status,
                acknowledged_by: alert.acknowledged_by,
                acknowledged_at: alert.acknowledged_at,
                resolution_note: alert.resolution_note,
                resolved_at: alert.resolved_at,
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
          is: (col: string, val: unknown) => {
            filters.push((r) => (r[col] ?? null) === val);
            return builder;
          },
          lte: (col: string, val: unknown) => {
            filters.push((r) => {
              const raw = r[col];
              if (typeof raw !== 'string' || typeof val !== 'string') return false;
              return Date.parse(raw) <= Date.parse(val);
            });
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
          update: (patch: Record<string, unknown>) => {
            const inner: Array<(r: Record<string, unknown>) => boolean> = [];
            const upd = {
              eq: (col: string, val: unknown) => {
                inner.push((r) => r[col] === val);
                return upd;
              },
              then: (resolve: (res: { error: null }) => void) => {
                for (const r of getTable(schemaName, table)) {
                  if (inner.every((fn) => fn(r))) Object.assign(r, patch);
                }
                resolve({ error: null });
              },
            };
            return upd;
          },
          upsert: async (row: Record<string, unknown>) => {
            const rows = getTable(schemaName, table);
            if (!rows.some((r) => r.idempotency_key && r.idempotency_key === row.idempotency_key)) {
              rows.push({ id: `out-${rows.length + 1}`, attempts: 0, ...row });
            }
            return { error: null };
          },
        };
        return builder;
      },
    }),
  })),
}));

function getTable(schema: string, table: string): Array<Record<string, unknown>> {
  if (schema === 'core' && table === 'patients') return db.patients;
  if (schema === 'core' && table === 'consents') {
    return [...db.consents].map((purpose) => ({
      id: `c-${purpose}`,
      patient_id: PATIENT_ID,
      purpose,
      revoked_at: null,
    }));
  }
  if (schema === 'clinical' && table === 'thresholds') return db.thresholds;
  if (schema === 'clinical' && table === 'vitals') return db.vitals;
  if (schema === 'clinical' && table === 'alerts') return db.alerts;
  if (schema === 'clinical' && table === 'checkins') return db.checkins;
  if (schema === 'ops' && table === 'outbox') return db.outbox;
  return [];
}

import { POST as postVital } from '@/app/api/v1/vitals/route';
import { POST as submitCheckin } from '@/app/api/v1/checkins/[id]/route';
import { GET as getAlerts } from '@/app/api/v1/alerts/route';
import { PATCH as patchAlert } from '@/app/api/v1/alerts/[id]/route';
import { processOutboxBatch } from '@/lib/outbox';

describe('Deterministic vital & symptom alert rules', () => {
  it('flags BP >= 180/120 and glucose < 70 or > 300 as urgent and respects custom thresholds', () => {
    const defaults = new Map<string, EffectiveThreshold>(Object.entries(DEFAULT_URGENT_THRESHOLDS));
    expect(evaluateVitalAlert({ type: 'bp', systolic: 180, diastolic: 90 }, defaults).severity).toBe('urgent');
    expect(evaluateVitalAlert({ type: 'bp', systolic: 140, diastolic: 120 }, defaults).severity).toBe('urgent');
    expect(evaluateVitalAlert({ type: 'bp', systolic: 120, diastolic: 80 }, defaults).severity).toBeNull();
    expect(evaluateVitalAlert({ type: 'blood_glucose', value: 65 }, defaults).severity).toBe('urgent');
    expect(evaluateVitalAlert({ type: 'blood_glucose', value: 320 }, defaults).severity).toBe('urgent');

    const custom = new Map<string, EffectiveThreshold>(defaults);
    custom.set('bp_systolic', {
      type: 'bp_systolic',
      urgentLow: null,
      urgentHigh: 165,
      watchLow: null,
      watchHigh: null,
    });
    expect(evaluateVitalAlert({ type: 'bp', systolic: 168, diastolic: 85 }, custom).severity).toBe('urgent');
  });

  it('evaluates BP and glucose watch bands and boundary values accurately', () => {
    const defaults = new Map<string, EffectiveThreshold>(Object.entries(DEFAULT_URGENT_THRESHOLDS));
    expect(DEMO_DEFAULT_VITAL_RULES.bp_systolic.status).toBe('demo default, pending clinician review');

    // BP boundaries: normal 91-139 / <90, watch <=90 or 140-179 / 90-119, urgent >=180 / >=120
    expect(evaluateVitalAlert({ type: 'bp', systolic: 91, diastolic: 70 }, defaults).severity).toBeNull();
    expect(evaluateVitalAlert({ type: 'bp', systolic: 139, diastolic: 89 }, defaults).severity).toBeNull();
    expect(evaluateVitalAlert({ type: 'bp', systolic: 90, diastolic: 70 }, defaults).severity).toBe('watch');
    expect(evaluateVitalAlert({ type: 'bp', systolic: 140, diastolic: 85 }, defaults).severity).toBe('watch');
    expect(evaluateVitalAlert({ type: 'bp', systolic: 120, diastolic: 90 }, defaults).severity).toBe('watch');
    expect(evaluateVitalAlert({ type: 'bp', systolic: 179, diastolic: 119 }, defaults).severity).toBe('watch');
    expect(evaluateVitalAlert({ type: 'bp', systolic: 180, diastolic: 119 }, defaults).severity).toBe('urgent');

    // Glucose boundaries: <70 urgent, 70..200 normal, 201..300 watch, >300 urgent
    expect(evaluateVitalAlert({ type: 'blood_glucose', value: 69 }, defaults).severity).toBe('urgent');
    expect(evaluateVitalAlert({ type: 'blood_glucose', value: 70 }, defaults).severity).toBeNull();
    expect(evaluateVitalAlert({ type: 'blood_glucose', value: 200 }, defaults).severity).toBeNull();
    expect(evaluateVitalAlert({ type: 'blood_glucose', value: 201 }, defaults).severity).toBe('watch');
    expect(evaluateVitalAlert({ type: 'blood_glucose', value: 300 }, defaults).severity).toBe('watch');
    expect(evaluateVitalAlert({ type: 'blood_glucose', value: 301 }, defaults).severity).toBe('urgent');
  });

  it('evaluates SpO2 and temperature (Celsius and Fahrenheit) boundaries and marks heart_rate/weight recorded-only', () => {
    // SpO2: <92 urgent, 92..94 watch, >=95 normal
    expect(evaluateVitalAlert({ type: 'spo2', value: 90, unit: '%' }).severity).toBe('urgent');
    expect(evaluateVitalAlert({ type: 'spo2', value: 90, unit: '%' }).callEmergency).toBe(true);
    expect(evaluateVitalAlert({ type: 'spo2', value: 91.9, unit: '%' }).severity).toBe('urgent');
    expect(evaluateVitalAlert({ type: 'spo2', value: 92, unit: '%' }).severity).toBe('watch');
    expect(evaluateVitalAlert({ type: 'spo2', value: 94, unit: '%' }).severity).toBe('watch');
    expect(evaluateVitalAlert({ type: 'spo2', value: 95, unit: '%' }).severity).toBeNull();

    // Temperature unit conversion (F and C)
    expect(normalizeTemperatureToCelsius(100.4, 'F').celsius).toBe(38);
    expect(normalizeTemperatureToCelsius(103.1, 'F').celsius).toBe(39.5);
    expect(evaluateVitalAlert({ type: 'temperature', value: 34.9, unit: 'C' }).severity).toBe('urgent');
    expect(evaluateVitalAlert({ type: 'temperature', value: 35.0, unit: 'C' }).severity).toBeNull();
    expect(evaluateVitalAlert({ type: 'temperature', value: 37.9, unit: 'C' }).severity).toBeNull();
    expect(evaluateVitalAlert({ type: 'temperature', value: 38.0, unit: 'C' }).severity).toBe('watch');
    expect(evaluateVitalAlert({ type: 'temperature', value: 39.4, unit: 'C' }).severity).toBe('watch');
    expect(evaluateVitalAlert({ type: 'temperature', value: 39.5, unit: 'C' }).severity).toBe('urgent');

    expect(evaluateVitalAlert({ type: 'temperature', value: 94.9, unit: 'F' }).severity).toBe('urgent');
    expect(evaluateVitalAlert({ type: 'temperature', value: 95.0, unit: 'F' }).severity).toBeNull();
    expect(evaluateVitalAlert({ type: 'temperature', value: 100.3, unit: 'F' }).severity).toBeNull();
    expect(evaluateVitalAlert({ type: 'temperature', value: 100.4, unit: 'F' }).severity).toBe('watch');
    expect(evaluateVitalAlert({ type: 'temperature', value: 103.0, unit: 'F' }).severity).toBe('watch');
    expect(evaluateVitalAlert({ type: 'temperature', value: 103.1, unit: 'F' }).severity).toBe('urgent');

    // Recorded-only vitals produce no alert and explicit evaluationNote
    const hr = evaluateVitalAlert({ type: 'heart_rate', value: 120, unit: 'bpm' });
    expect(hr.severity).toBeNull();
    expect(hr.evaluated).toBe(false);
    expect(hr.evaluationNote).toBe(RECORDED_ONLY_VITAL_NOTE);

    const wt = evaluateVitalAlert({ type: 'weight', value: 60, unit: 'kg' });
    expect(wt.severity).toBeNull();
    expect(wt.evaluated).toBe(false);
    expect(wt.evaluationNote).toBe(RECORDED_ONLY_VITAL_NOTE);
  });

  it('respects threshold override precedence (per-patient > global DB > code defaults)', () => {
    const merged = buildEffectiveThresholdMap(
      [{ type: 'bp_systolic', urgent_low: null, urgent_high: 180, watch_low: null, watch_high: null }],
      [{ type: 'bp_systolic', urgent_low: null, urgent_high: 165, watch_low: null, watch_high: 130 }]
    );
    expect(merged.get('bp_systolic')?.watchHigh).toBe(130);
    expect(merged.get('bp_systolic')?.urgentHigh).toBe(165);
    expect(evaluateVitalAlert({ type: 'bp', systolic: 135, diastolic: 80 }, merged).severity).toBe('watch');
    expect(evaluateVitalAlert({ type: 'bp', systolic: 166, diastolic: 80 }, merged).severity).toBe('urgent');
  });

  it('detects urgent check-in symptoms deterministically with English and Hindi negation handling', () => {
    // Affirmed English & Hindi
    expect(detectUrgentSymptoms(['chest pain'], '')).toEqual(['chest pain']);
    expect(detectUrgentSymptoms([], 'Feeling severe breathlessness today')).toEqual(['breathlessness']);
    expect(detectUrgentSymptoms([], 'chest pain')).toEqual(['chest pain']);
    expect(detectUrgentSymptoms([], 'सीने में दर्द है')).toEqual(['chest pain']);
    expect(detectUrgentSymptoms([], 'छाती में दर्द है')).toEqual(['chest pain']);
    expect(detectUrgentSymptoms([], 'Mild headache')).toEqual([]);

    // Negated English (preceding window)
    expect(detectUrgentSymptoms([], 'no chest pain')).toEqual([]);
    expect(detectUrgentSymptoms([], 'NO CHEST PAIN!')).toEqual([]);
    expect(detectUrgentSymptoms([], 'no chest pain, feeling fine')).toEqual([]);
    expect(detectUrgentSymptoms([], 'without chest pain')).toEqual([]);
    expect(detectUrgentSymptoms([], 'Patient denies chest-pain or shortness of breath')).toEqual([]);
    expect(
      detectUrgentSymptoms([], 'Patient denies fever, cough, cold, headache or chest pain')
    ).toEqual(['chest pain']); // Outside 4-word negation window -> conservative safety alert
    expect(detectUrgentSymptoms([], 'not having chest pain; never fainted; absence of confusion')).toEqual([]);

    // Negated Hindi (following & preceding)
    expect(detectUrgentSymptoms([], 'छाती में दर्द नहीं')).toEqual([]);
    expect(detectUrgentSymptoms([], 'सीने में दर्द नहीं है।')).toEqual([]);
    expect(detectUrgentSymptoms([], 'सीने में दर्द न')).toEqual([]);
    expect(detectUrgentSymptoms([], 'नहीं हो रहा सीने में दर्द')).toEqual([]);

    // Contrast & mixed negated + affirmed -> safety bias alerts
    expect(detectUrgentSymptoms([], 'no fever but chest pain')).toEqual(['chest pain']);
    expect(detectUrgentSymptoms([], 'no chest pain earlier, now chest pain again')).toEqual([
      'chest pain',
    ]);
    expect(detectUrgentSymptoms([], 'छाती में दर्द नहीं लेकिन सांस फूलना')).toEqual([
      'breathlessness',
    ]);
    expect(detectUrgentSymptoms([], 'no chest pain yesterday, today CHEST PAIN.')).toEqual([
      'chest pain',
    ]);
  });
});

describe('Phase 4 Gate: high BP entry reaches doctor screen and escalates if unacknowledged', () => {
  beforeEach(() => {
    db.thresholds.length = 0;
    db.vitals.length = 0;
    db.alerts.length = 0;
    db.checkins.length = 0;
    db.outbox.length = 0;
    db.auditLog.length = 0;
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
  });

  it('creates urgent alert on high BP, delivers to doctor queue, escalates, and resolves', async () => {
    // 1. Patient submits high BP 188/122 with ALERT_ESCALATION_MINUTES=2
    const origEscMinutes = process.env.ALERT_ESCALATION_MINUTES;
    process.env.ALERT_ESCALATION_MINUTES = '2';
    try {
      const vitalRes = await postVital(
        new Request('http://localhost:3000/api/v1/vitals', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            patientId: PATIENT_ID,
            type: 'bp',
            systolic: 188,
            diastolic: 122,
            unit: 'mmHg',
          }),
        })
      );
      expect(vitalRes.status).toBe(201);
      const vitalJson = await vitalRes.json();
      expect(vitalJson.severity).toBe('urgent');
      expect(vitalJson.callEmergency).toBe(true);
      expect(vitalJson.emergencyMessage).toBe('Call 108 / 112 now');

      // Immediate worker run in vitals route dispatches alert.notify right away
      const notifyJob = db.outbox.find(
        (j) =>
          j.event_type === 'alert.notify' &&
          (j.payload as { event?: string })?.event !== 'escalated'
      );
      expect(notifyJob?.status).toBe('done');

      // alert.escalate is scheduled ~2 min in the future and NOT due immediately
      const escJob = db.outbox.find((j) => j.event_type === 'alert.escalate');
      expect(escJob?.status).toBe('pending');
      const runAfterDeltaMs = Date.parse(String(escJob?.run_after)) - Date.now();
      expect(runAfterDeltaMs).toBeGreaterThan(60_000);
      expect(runAfterDeltaMs).toBeLessThanOrEqual(2 * 60_000 + 5000);

      // Running worker before due time keeps alert open
      await processOutboxBatch(10);
      expect(db.alerts[0]?.status).toBe('open');

      // 2. Doctor opens alerts screen -> sees the high BP alert immediately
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

      const docAlertsRes = await getAlerts(
        new Request('http://localhost:3000/api/v1/alerts?status=open,escalated')
      );
      expect(docAlertsRes.status).toBe(200);
      const docAlerts = await docAlertsRes.json();
      expect(docAlerts.items).toHaveLength(1);
      expect(docAlerts.items[0]?.severity).toBe('urgent');
      expect(docAlerts.items[0]?.reason).toContain('188/122');

      // 3. Once 2 minutes elapse and worker runs, alert status becomes 'escalated'
      // and an escalated notification job is enqueued
      await processOutboxBatch(10, { now: new Date(Date.now() + 2 * 60 * 1000 + 5000) });
      expect(db.alerts[0]?.status).toBe('escalated');
      expect(
        db.outbox.some(
          (j) =>
            j.event_type === 'alert.notify' &&
            (j.payload as { event?: string })?.event === 'escalated'
        )
      ).toBe(true);

      // 4. Doctor resolves the escalated alert with a resolution note
      const alertId = docAlerts.items[0]!.id as string;
      const resolveRes = await patchAlert(
        new Request(`http://localhost:3000/api/v1/alerts/${alertId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            status: 'resolved',
            resolutionNote: 'Contacted patient and adjusted Amlodipine',
          }),
        }),
        { params: Promise.resolve({ id: alertId }) }
      );
      expect(resolveRes.status).toBe(200);
      const resolveJson = await resolveRes.json();
      expect(resolveJson.status).toBe('resolved');
    } finally {
      if (origEscMinutes !== undefined) process.env.ALERT_ESCALATION_MINUTES = origEscMinutes;
      else delete process.env.ALERT_ESCALATION_MINUTES;
    }
  });

  it('triggers urgent alert and emergency prompt on urgent check-in symptom', async () => {
    const res = await submitCheckin(
      new Request('http://localhost:3000/api/v1/checkins/new', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          medicinesTaken: 'all',
          sideEffects: [],
          symptoms: ['chest pain'],
          newProblems: 'Started 30 mins ago',
          alertFollowup: '',
        }),
      }),
      { params: Promise.resolve({ id: 'new' }) }
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.callEmergency).toBe(true);
    expect(json.urgentSymptoms).toContain('chest pain');
    expect(db.alerts).toHaveLength(1);
    expect(db.outbox.some((j) => j.event_type === 'checkin.summarize')).toBe(true);
    expect(db.outbox.some((j) => j.event_type === 'alert.notify' && j.status === 'done')).toBe(true);
    expect(db.outbox.some((j) => j.event_type === 'alert.escalate' && j.status === 'pending')).toBe(true);
  });

  it('evaluates SpO2 90 (urgent), temperature watch band (watch), and heart_rate (recorded only) through POST /api/v1/vitals', async () => {
    const spo2Res = await postVital(
      new Request('http://localhost:3000/api/v1/vitals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patientId: PATIENT_ID,
          type: 'spo2',
          value: 90,
          unit: '%',
        }),
      })
    );
    expect(spo2Res.status).toBe(201);
    const spo2Json = await spo2Res.json();
    expect(spo2Json.severity).toBe('urgent');
    expect(spo2Json.callEmergency).toBe(true);
    expect(spo2Json.evaluated).toBe(true);

    const tempRes = await postVital(
      new Request('http://localhost:3000/api/v1/vitals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patientId: PATIENT_ID,
          type: 'temperature',
          value: 101.2,
          unit: 'F',
        }),
      })
    );
    expect(tempRes.status).toBe(201);
    const tempJson = await tempRes.json();
    expect(tempJson.severity).toBe('watch');
    expect(tempJson.callEmergency).toBe(false);
    expect(tempJson.evaluated).toBe(true);

    const hrRes = await postVital(
      new Request('http://localhost:3000/api/v1/vitals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patientId: PATIENT_ID,
          type: 'heart_rate',
          value: 95,
          unit: 'bpm',
        }),
      })
    );
    expect(hrRes.status).toBe(201);
    const hrJson = await hrRes.json();
    expect(hrJson.severity).toBeNull();
    expect(hrJson.evaluated).toBe(false);
    expect(hrJson.evaluationNote).toBe(RECORDED_ONLY_VITAL_NOTE);
    expect(db.alerts).toHaveLength(2);
  });

  it('creates no urgent alert for check-in saying "no chest pain, feeling fine"', async () => {
    const res = await submitCheckin(
      new Request('http://localhost:3000/api/v1/checkins/new', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          medicinesTaken: 'all',
          sideEffects: [],
          symptoms: [],
          newProblems: 'no chest pain, feeling fine',
          alertFollowup: '',
        }),
      }),
      { params: Promise.resolve({ id: 'new' }) }
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.callEmergency).toBe(false);
    expect(json.urgentSymptoms).toEqual([]);
    expect(json.alertId).toBeNull();
    expect(db.alerts).toHaveLength(0);
  });
});
