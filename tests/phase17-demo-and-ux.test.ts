import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockSignInWithPassword,
  mockSignOut,
  mockUserMaybeSingle,
  mockWriteAuditLog,
} = vi.hoisted(() => ({
  mockSignInWithPassword: vi.fn(),
  mockSignOut: vi.fn(),
  mockUserMaybeSingle: vi.fn(),
  mockWriteAuditLog: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(async () => ({
    auth: {
      signInWithPassword: mockSignInWithPassword,
      signOut: mockSignOut,
    },
  })),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminSupabaseClient: vi.fn(() => ({
    schema: () => ({
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: mockUserMaybeSingle,
          }),
        }),
      }),
    }),
  })),
}));

vi.mock('@/lib/audit', () => ({
  writeAuditLog: mockWriteAuditLog,
}));

import { POST as demoLoginPost } from '@/app/api/v1/auth/demo/route';
import { calculatePrescriptionSavings } from '@/lib/pharmacy/savings';
import { resetRateLimitMemoryForTests } from '@/lib/rate-limit';

describe('Phase 17: demo login gate, savings helper, CI & pitch facts', () => {
  const origDemoMode = process.env.DEMO_MODE;
  const origDemoPassword = process.env.DEMO_LOGIN_PASSWORD;
  const origSeedPassword = process.env.SEED_DEFAULT_PASSWORD;

  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimitMemoryForTests();
    process.env.DEMO_LOGIN_PASSWORD = 'demo-only-sentinel-pw';
  });

  afterEach(() => {
    if (origDemoMode !== undefined) process.env.DEMO_MODE = origDemoMode;
    else delete process.env.DEMO_MODE;
    if (origDemoPassword !== undefined) process.env.DEMO_LOGIN_PASSWORD = origDemoPassword;
    else delete process.env.DEMO_LOGIN_PASSWORD;
    if (origSeedPassword !== undefined) process.env.SEED_DEFAULT_PASSWORD = origSeedPassword;
    else delete process.env.SEED_DEFAULT_PASSWORD;
  });

  it('returns 404 when DEMO_MODE is unset or false', async () => {
    delete process.env.DEMO_MODE;
    const resUnset = await demoLoginPost(
      new Request('http://localhost:3000/api/v1/auth/demo', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          origin: 'http://localhost:3000',
        },
        body: JSON.stringify({ role: 'patient' }),
      })
    );
    expect(resUnset.status).toBe(404);

    process.env.DEMO_MODE = 'false';
    const resFalse = await demoLoginPost(
      new Request('http://localhost:3000/api/v1/auth/demo', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          origin: 'http://localhost:3000',
        },
        body: JSON.stringify({ role: 'patient' }),
      })
    );
    expect(resFalse.status).toBe(404);
  });

  it('blocks doctor and admin roles even when DEMO_MODE=true', async () => {
    process.env.DEMO_MODE = 'true';

    for (const blockedRole of ['doctor', 'admin']) {
      const res = await demoLoginPost(
        new Request('http://localhost:3000/api/v1/auth/demo', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            origin: 'http://localhost:3000',
          },
          body: JSON.stringify({ role: blockedRole }),
        })
      );
      expect(res.status).toBe(403);
      expect(mockSignInWithPassword).not.toHaveBeenCalled();
    }
  });

  it('allows only whitelisted roles when DEMO_MODE=true without leaking passwords', async () => {
    process.env.DEMO_MODE = 'true';

    const cases = [
      { role: 'patient', email: 'patient.rampur.seed@sehatsetu.example', redirectTo: '/patient' },
      { role: 'health_worker', email: 'hw.rampur.seed@sehatsetu.example', redirectTo: '/health-worker' },
      { role: 'pharmacist', email: 'pharmacist.seed@sehatsetu.example', redirectTo: '/pharmacy' },
    ] as const;

    for (const c of cases) {
      mockSignInWithPassword.mockResolvedValueOnce({
        data: { user: { id: `auth-${c.role}` } },
        error: null,
      });
      mockUserMaybeSingle.mockResolvedValueOnce({
        data: { id: `user-${c.role}`, role: c.role, status: 'active', language: 'en' },
      });

      const res = await demoLoginPost(
        new Request('http://localhost:3000/api/v1/auth/demo', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            origin: 'http://localhost:3000',
          },
          body: JSON.stringify({ role: c.role }),
        })
      );

      expect(res.status).toBe(200);
      const raw = await res.text();
      expect(raw).not.toContain('demo-only-sentinel-pw');
      const json = JSON.parse(raw) as { role: string; redirectTo: string };
      expect(json.role).toBe(c.role);
      expect(json.redirectTo).toBe(c.redirectTo);
      expect(mockSignInWithPassword).toHaveBeenLastCalledWith({
        email: c.email,
        password: 'demo-only-sentinel-pw',
      });
    }

    const landingClient = readFileSync(
      join(process.cwd(), 'src', 'components', 'LandingPageClient.tsx'),
      'utf8'
    );
    expect(landingClient).not.toContain('SEED_DEFAULT_PASSWORD');
    expect(landingClient).not.toContain('DEMO_LOGIN_PASSWORD');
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
        { id: 'med-1', unitPriceInr: 0.75, marketPriceInr: 3.2 }, // saves 2.45/unit * 20 = 49.00
        { id: 'med-2', unitPriceInr: 2.0, marketPriceInr: 1.5 }, // clamped at 0 savings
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
