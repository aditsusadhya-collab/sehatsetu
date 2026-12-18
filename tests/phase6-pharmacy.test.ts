import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  computeMedicineForecast,
  DEFAULT_DEMAND_BUFFER_PCT,
  DEFAULT_DEMAND_HORIZON_DAYS,
  rankAffordableAlternatives,
} from '@/lib/pharmacy/forecast';
import { getCopy } from '@/lib/i18n';

const VILLAGE_ID = '11111111-1111-4111-8111-111111111111';
const PHARMACY_ID = '55551111-1111-4111-8111-111111111111';
const MED_MET_ID = 'aaaa1111-1111-4111-8111-111111111111';
const MED_GLIM_ID = 'aaaa2222-2222-4222-8222-222222222222';
const BATCH_ID = 'bbbb1111-1111-4111-8111-111111111111';

const db = {
  actor: {
    authId: 'auth-ph-1',
    userId: 'user-ph-1',
    role: 'pharmacist' as 'pharmacist' | 'patient' | 'doctor',
    status: 'active' as const,
    fullName: 'Deepak Tiwari',
    language: 'en' as 'en' | 'hi',
    villageIds: [VILLAGE_ID],
    staffVerifiedAt: '2026-12-01T00:00:00Z',
    aal: 'aal2' as const,
  },
  pharmacies: [{ id: PHARMACY_ID, village_id: VILLAGE_ID, name: 'Rampur Gram Pharmacy' }],
  medicines: [
    {
      id: MED_MET_ID,
      generic_name: 'Metformin',
      strength: '500 mg',
      form: 'tablet',
      condition_tag: 'Type 2 Diabetes',
      unit_price_inr: 0.75,
      market_price_inr: 3.2,
      is_jan_aushadhi: true,
    },
    {
      id: MED_GLIM_ID,
      generic_name: 'Glimepiride',
      strength: '1 mg',
      form: 'tablet',
      condition_tag: 'Type 2 Diabetes',
      unit_price_inr: 0.9,
      market_price_inr: 4.8,
      is_jan_aushadhi: true,
    },
  ],
  batches: [
    {
      id: BATCH_ID,
      pharmacy_id: PHARMACY_ID,
      medicine_id: MED_MET_ID,
      batch_no: 'RM-MET-01',
      expiry_date: '2099-01-01',
      quantity: 30,
    },
  ],
  activeRxUnitsByMed: new Map<string, number>(),
  villageSharesRaw: [
    { condition_name: 'Hypertension', patient_count: 7, share_pct: 35 },
    { condition_name: 'Rare Disorder', patient_count: 3, share_pct: 15 },
  ],
  forecasts: [] as Array<Record<string, unknown>>,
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
        if (fnName === 'get_aggregated_demand_inputs') {
          return {
            data: db.medicines.map((m) => ({
              medicine_id: m.id,
              active_rx_units: db.activeRxUnitsByMed.get(m.id) ?? 0,
              avg_non_rx_units: 0,
            })),
            error: null,
          };
        }
        if (fnName === 'get_village_disease_shares') {
          // Enforce >= 5 privacy threshold just like Postgres SQL function
          return {
            data: db.villageSharesRaw.filter((s) => s.patient_count >= 5),
            error: null,
          };
        }
        if (fnName === 'dispense_stock') {
          const b = db.batches.find((x) => x.id === args.p_batch_id);
          if (!b) return { data: null, error: { message: 'Batch not found' } };
          b.quantity -= Number(args.p_quantity);
          return {
            data: [
              {
                batch_id: b.id,
                pharmacy_id: b.pharmacy_id,
                medicine_id: b.medicine_id,
                remaining_quantity: b.quantity,
              },
            ],
            error: null,
          };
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
          order: () => builder,
          limit: () => builder,
          upsert: async (row: Record<string, unknown>) => {
            db.forecasts.push(row);
            return { error: null };
          },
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
  if (schema === 'pharmacy' && table === 'pharmacies') return db.pharmacies;
  if (schema === 'pharmacy' && table === 'medicines') return db.medicines;
  if (schema === 'pharmacy' && table === 'batches') return db.batches;
  return [];
}

import { GET as getForecasts } from '@/app/api/v1/forecasts/route';
import { POST as postDispense } from '@/app/api/v1/dispense/route';
import { GET as getPatients } from '@/app/api/v1/patients/route';
import { GET as getAlerts } from '@/app/api/v1/alerts/route';

describe('Pharmacy forecast math & affordable alternatives', () => {
  it('excludes stock that expires before it can be consumed', () => {
    const result = computeMedicineForecast({
      activeRxUnits: 60, // 2 units/day over 30 days
      avgNonRxUnits: 0,
      batches: [
        { expiryDate: '2026-12-19', quantity: 50 }, // 10 days left -> max 20 usable, 30 wasted
      ],
      horizonDays: 30,
      bufferPct: 0.2,
      todayIso: '2026-12-09',
    });

    expect(result.predictedNeed).toBe(60);
    expect(result.usableStock).toBe(20);
    expect(result.expiringWastedUnits).toBe(30);
    expect(result.reorderQty).toBe(52); // max(0, ceil(60 * 1.2 - 20))
  });

  it('ranks 2-3 alternatives for the same condition with cheapest Jan Aushadhi option first', () => {
    const options = rankAffordableAlternatives('Type 2 Diabetes', [
      {
        id: '2',
        genericName: 'Glimepiride',
        strength: '1 mg',
        form: 'tablet',
        conditionTag: 'Type 2 Diabetes',
        unitPriceInr: 0.9,
        marketPriceInr: 4.8,
        isJanAushadhi: true,
      },
      {
        id: '1',
        genericName: 'Metformin',
        strength: '500 mg',
        form: 'tablet',
        conditionTag: 'Type 2 Diabetes',
        unitPriceInr: 0.75,
        marketPriceInr: 3.2,
        isJanAushadhi: true,
      },
    ]);

    expect(options[0]?.genericName).toBe('Metformin');
    expect(options[0]?.savingsPerUnitInr).toBe(2.45);
  });

  it('exposes honest demand-estimate i18n copy in EN and HI with buffer tied to server constant', () => {
    const enCopy = getCopy('en').pharmacy.demandEstimate;
    const hiCopy = getCopy('hi').pharmacy.demandEstimate;

    expect(enCopy.navLabel).toBe('Demand estimate');
    expect(enCopy.subtitle.toLowerCase()).toContain('prescription-driven demand estimate');
    expect(enCopy.expiringUnusedLabel).toBe('Units that would expire unused');
    expect(hiCopy.navLabel).toBe('मांग अनुमान');
    expect(hiCopy.expiringUnusedLabel).toBe('बिना उपयोग समाप्त होने वाली इकाइयाँ');

    const bufferPercent = Math.round(DEFAULT_DEMAND_BUFFER_PCT * 100);
    const renderedFormulaEn = enCopy.formulaNote.replace('{buffer}', String(bufferPercent));
    expect(renderedFormulaEn).toBe(
      `Active prescription units + average walk-in use, plus a ${bufferPercent}% buffer. Stock that will expire before it can be used is not counted.`
    );
    expect(hiCopy.formulaNote.replace('{buffer}', String(bufferPercent))).toContain(`${bufferPercent}%`);

    for (const value of [...Object.values(enCopy), ...Object.values(hiCopy)]) {
      expect(value.toLowerCase()).not.toContain('forecast');
      expect(value.toLowerCase()).not.toContain('predict');
      expect(value.toLowerCase()).not.toContain('machine learning');
      expect(value.toLowerCase()).not.toContain('ai-powered');
    }

    const defaultCalc = computeMedicineForecast({
      activeRxUnits: 10,
      avgNonRxUnits: 0,
      batches: [],
      todayIso: '2026-12-09',
    });
    expect(defaultCalc.bufferPct).toBe(DEFAULT_DEMAND_BUFFER_PCT);
    expect(defaultCalc.horizonDays).toBe(DEFAULT_DEMAND_HORIZON_DAYS);
  });
});

describe('Phase 6 Gate: new prescription changes forecast & hides groups < 5 & blocks pharmacist clinical access', () => {
  beforeEach(() => {
    db.activeRxUnitsByMed.clear();
    db.batches[0]!.quantity = 30;
    db.forecasts.length = 0;
    db.actor = {
      authId: 'auth-ph-1',
      userId: 'user-ph-1',
      role: 'pharmacist',
      status: 'active',
      fullName: 'Deepak Tiwari',
      language: 'en',
      villageIds: [VILLAGE_ID],
      staffVerifiedAt: '2026-12-01T00:00:00Z',
      aal: 'aal2',
    };
  });

  it('blocks pharmacist from clinical patient & alert endpoints', async () => {
    const pRes = await getPatients(new Request('http://localhost:3000/api/v1/patients'));
    expect(pRes.status).toBe(403);
    const aRes = await getAlerts(new Request('http://localhost:3000/api/v1/alerts'));
    expect(aRes.status).toBe(403);
  });

  it('recomputes forecast when a new prescription adds demand and when stock is dispensed', async () => {
    // 1. Baseline forecast (0 Rx demand, 30 units in stock)
    const beforeRes = await getForecasts(new Request('http://localhost:3000/api/v1/forecasts'));
    expect(beforeRes.status).toBe(200);
    const beforeJson = await beforeRes.json();
    const metBefore = beforeJson.items.find((i: { medicineId: string }) => i.medicineId === MED_MET_ID);
    expect(metBefore.predictedNeed).toBe(0);
    expect(metBefore.reorderQty).toBe(0);

    // Village disease shares hide groups < 5
    expect(beforeJson.villageShares).toHaveLength(1);
    expect(beforeJson.villageShares[0]?.conditionName).toBe('Hypertension');

    // 2. New prescription adds 60 units of Metformin over 30 days
    db.activeRxUnitsByMed.set(MED_MET_ID, 60);
    const afterRxRes = await getForecasts(new Request('http://localhost:3000/api/v1/forecasts'));
    expect(afterRxRes.status).toBe(200);
    const afterRxJson = await afterRxRes.json();
    const metAfterRx = afterRxJson.items.find((i: { medicineId: string }) => i.medicineId === MED_MET_ID);
    expect(metAfterRx.predictedNeed).toBe(60);
    expect(metAfterRx.usableStock).toBe(30);
    expect(metAfterRx.reorderQty).toBe(42); // ceil(60 * 1.2 - 30) = 42
    expect(metAfterRx.alternatives.length).toBeGreaterThanOrEqual(2);

    // 3. Dispense 10 units -> usableStock drops to 20, reorderQty rises to 52
    const dispRes = await postDispense(
      new Request('http://localhost:3000/api/v1/dispense', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ batchId: BATCH_ID, quantity: 10 }),
      })
    );
    expect(dispRes.status).toBe(200);

    const afterDispRes = await getForecasts(new Request('http://localhost:3000/api/v1/forecasts'));
    const afterDispJson = await afterDispRes.json();
    const metAfterDisp = afterDispJson.items.find(
      (i: { medicineId: string }) => i.medicineId === MED_MET_ID
    );
    expect(metAfterDisp.usableStock).toBe(20);
    expect(metAfterDisp.reorderQty).toBe(52);
  });
});
