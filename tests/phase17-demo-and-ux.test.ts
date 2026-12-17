import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEMO_ACCOUNTS } from '@/lib/demo-accounts';
import { calculatePrescriptionSavings } from '@/lib/pharmacy/savings';

describe('Phase 17 UX savings, CI & pitch facts', () => {
  it('defines all 13 fictional @sehatsafe.example accounts with deterministic patients', () => {
    expect(DEMO_ACCOUNTS).toHaveLength(13);
    const patients = DEMO_ACCOUNTS.filter((a) => a.role === 'patient');
    const doctors = DEMO_ACCOUNTS.filter((a) => a.role === 'doctor');
    const hws = DEMO_ACCOUNTS.filter((a) => a.role === 'health_worker');
    const pharmacists = DEMO_ACCOUNTS.filter((a) => a.role === 'pharmacist');
    const admins = DEMO_ACCOUNTS.filter((a) => a.role === 'admin');

    expect(admins).toHaveLength(1);
    expect(doctors).toHaveLength(3);
    expect(hws).toHaveLength(2);
    expect(pharmacists).toHaveLength(2);
    expect(patients).toHaveLength(5);
    expect(new Set(patients.map((p) => p.patientCode)).size).toBe(5);
  });

  it('computes sum of per-unit generic savings * quantity accurately', () => {
    const summary = calculatePrescriptionSavings(
      [
        {
          medicineId: 'med-1',
          timesPerDay: 2,
          unitsPerDose: 1,
          startDate: '2026-12-01',
          endDate: '2026-12-10', // 10 days * 2 * 1 = 20 units
        },
        {
          medicineId: 'med-2',
          timesPerDay: 1,
          unitsPerDose: 1,
          startDate: '2026-12-01',
          endDate: '2026-12-05', // 5 days * 1 * 1 = 5 units
        },
      ],
      [
        { id: 'med-1', unitPriceInr: 0.75, marketPriceInr: 3.2 },
        { id: 'med-2', unitPriceInr: 2.0, marketPriceInr: 1.5 },
      ]
    );

    expect(summary.totalUnits).toBe(25);
    expect(summary.clinicCostInr).toBe(25);
    expect(summary.marketCostInr).toBe(74);
    expect(summary.savingsInr).toBe(49);
  });

  it('keeps required pitch lines and offline CI workflow steps', () => {
    const pitch = readFileSync(join(process.cwd(), 'docs', 'PITCH_FACTS.md'), 'utf8');
    expect(pitch).toContain('Offline queue for vitals and check-ins is the next build');
    expect(pitch).toContain('QR tokens can be revoked at any time; expiry is the next hardening step.');
    expect(pitch).toContain('4,413');
    expect(pitch).toContain('21,964');
    expect(pitch).toContain('79.9%');

    const ci = readFileSync(join(process.cwd(), '.github', 'workflows', 'ci.yml'), 'utf8');
    expect(ci).toContain('npm ci');
    expect(ci).toContain('npm run type-check');
    expect(ci).toContain('npm run lint');
    expect(ci).toContain('vitest run');
  });
});
