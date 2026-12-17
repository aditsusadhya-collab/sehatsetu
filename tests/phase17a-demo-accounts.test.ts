import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const TEST_TOTP_SECRET = 'JBSWY3DPEHPK3PXP'; // RFC 4648 test secret ("Hello!")

const {
  sessionState,
  mockSignInWithPassword,
  mockSignOut,
  mockGetUser,
  mockListFactors,
  mockChallenge,
  mockVerify,
  mockGetAal,
  mockUserMaybeSingle,
  mockStaffMaybeSingle,
  mockWriteAuditLog,
} = vi.hoisted(() => ({
  sessionState: {
    user: null as {
      id: string;
      email: string;
      app_metadata?: Record<string, unknown>;
      last_sign_in_at?: string;
    } | null,
    aal: 'aal1' as 'aal1' | 'aal2',
  },
  mockSignInWithPassword: vi.fn(),
  mockSignOut: vi.fn(),
  mockGetUser: vi.fn(),
  mockListFactors: vi.fn(),
  mockChallenge: vi.fn(),
  mockVerify: vi.fn(),
  mockGetAal: vi.fn(),
  mockUserMaybeSingle: vi.fn(),
  mockStaffMaybeSingle: vi.fn(),
  mockWriteAuditLog: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(async () => ({
    auth: {
      signInWithPassword: mockSignInWithPassword,
      signOut: mockSignOut,
      getUser: mockGetUser,
      mfa: {
        listFactors: mockListFactors,
        challenge: mockChallenge,
        verify: mockVerify,
        getAuthenticatorAssuranceLevel: mockGetAal,
      },
    },
  })),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminSupabaseClient: vi.fn(() => ({
    schema: () => ({
      from: (table: string) => ({
        select: () => ({
          eq: () => ({
            maybeSingle: table === 'staff' ? mockStaffMaybeSingle : mockUserMaybeSingle,
          }),
        }),
      }),
    }),
  })),
}));

vi.mock('@/lib/audit', () => ({
  writeAuditLog: mockWriteAuditLog,
}));

import { authenticateRequest } from '@/lib/auth';
import { POST as demoLoginPost } from '@/app/api/v1/auth/demo-login/route';
import {
  DEMO_ACCOUNTS,
  getSafeDemoAccountsForUi,
  isEligibleDemoAuthUser,
} from '@/lib/demo-accounts';
import {
  buildDemoClinicalSummary,
  buildDemoPharmacyBatches,
  extractTargetProjectHost,
  hasConfirmDemoDbFlag,
} from '@/lib/demo-seed-data';
import { resetRateLimitMemoryForTests } from '@/lib/rate-limit';
import { generateTotpCode } from '@/lib/totp';

function makeDemoRequest(body: unknown, ip = '203.0.113.10') {
  return new Request('http://localhost:3000/api/v1/auth/demo-login', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      origin: 'http://localhost:3000',
      'x-forwarded-for': ip,
    },
    body: JSON.stringify(body),
  });
}

describe('Phase 17-A: Demo Accounts & One-Click Demo Login', () => {
  const origDemoMode = process.env.DEMO_MODE;
  const origDemoPw = process.env.DEMO_LOGIN_PASSWORD;
  const origSeedPw = process.env.SEED_DEFAULT_PASSWORD;
  const origTotpMap = process.env.DEMO_TOTP_SECRETS;

  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimitMemoryForTests();
    sessionState.user = null;
    sessionState.aal = 'aal1';

    process.env.DEMO_MODE = 'true';
    process.env.DEMO_LOGIN_PASSWORD = 'demo-only-sentinel-pw';
    process.env.DEMO_TOTP_SECRETS = JSON.stringify({
      'admin-demo': TEST_TOTP_SECRET,
      'doctor-a': TEST_TOTP_SECRET,
      'doctor-b': TEST_TOTP_SECRET,
      'doctor-c': TEST_TOTP_SECRET,
    });

    mockSignOut.mockImplementation(async () => {
      sessionState.user = null;
      sessionState.aal = 'aal1';
      return { error: null };
    });
    mockGetUser.mockImplementation(async () => ({
      data: { user: sessionState.user },
      error: sessionState.user ? null : { message: 'No session' },
    }));
    mockGetAal.mockImplementation(async () => ({
      data: { currentLevel: sessionState.aal, nextLevel: sessionState.aal },
      error: null,
    }));
  });

  afterEach(() => {
    if (origDemoMode !== undefined) process.env.DEMO_MODE = origDemoMode;
    else delete process.env.DEMO_MODE;
    if (origDemoPw !== undefined) process.env.DEMO_LOGIN_PASSWORD = origDemoPw;
    else delete process.env.DEMO_LOGIN_PASSWORD;
    if (origSeedPw !== undefined) process.env.SEED_DEFAULT_PASSWORD = origSeedPw;
    else delete process.env.SEED_DEFAULT_PASSWORD;
    if (origTotpMap !== undefined) process.env.DEMO_TOTP_SECRETS = origTotpMap;
    else delete process.env.DEMO_TOTP_SECRETS;
  });

  it('returns 404 when DEMO_MODE is unset or false', async () => {
    delete process.env.DEMO_MODE;
    const resUnset = await demoLoginPost(makeDemoRequest({ accountKey: 'patient-meena' }));
    expect(resUnset.status).toBe(404);

    process.env.DEMO_MODE = 'false';
    const resFalse = await demoLoginPost(makeDemoRequest({ accountKey: 'doctor-a' }));
    expect(resFalse.status).toBe(404);
  });

  it('rejects unknown keys, client email/password payloads, and non-@sehatsafe.example or unflagged users', async () => {
    // Unknown key
    const unknownRes = await demoLoginPost(makeDemoRequest({ accountKey: 'not-a-demo-user' }));
    expect(unknownRes.status).toBe(403);

    // Client attempts to supply email or password
    const emailPayloadRes = await demoLoginPost(
      makeDemoRequest({ email: 'doctor@realhospital.org', password: 'secret' })
    );
    expect(emailPayloadRes.status).toBe(400);

    const mixedPayloadRes = await demoLoginPost(
      makeDemoRequest({ accountKey: 'patient-meena', email: 'real@gmail.com' })
    );
    expect(mixedPayloadRes.status).toBe(400);

    // Defense-in-depth helper & route check: refuse non-@sehatsafe.example or missing is_demo flag
    expect(isEligibleDemoAuthUser('real.user@gmail.com', { is_demo: true })).toBe(false);
    expect(isEligibleDemoAuthUser('meena.patient@sehatsafe.example', {})).toBe(false);

    mockSignInWithPassword.mockResolvedValueOnce({
      data: {
        user: {
          id: 'auth-rogue',
          email: 'doctor@realhospital.org',
          app_metadata: { is_demo: false },
        },
      },
      error: null,
    });
    const rogueRes = await demoLoginPost(makeDemoRequest({ accountKey: 'patient-meena' }));
    expect(rogueRes.status).toBe(403);
    expect(mockSignOut).toHaveBeenCalled();
  });

  it('enforces rate limiting and writes audit rows without returning passwords or secrets', async () => {
    mockSignInWithPassword.mockResolvedValue({
      data: {
        user: {
          id: 'auth-meena',
          email: 'meena.patient@sehatsafe.example',
          app_metadata: { is_demo: true, demo_account_key: 'patient-meena' },
        },
      },
      error: null,
    });
    mockUserMaybeSingle.mockResolvedValue({
      data: { id: 'user-meena', role: 'patient', status: 'active', language: 'hi' },
    });

    const firstRes = await demoLoginPost(makeDemoRequest({ accountKey: 'patient-meena' }, '198.51.100.7'));
    expect(firstRes.status).toBe(200);

    const raw = await firstRes.text();
    expect(raw).not.toContain('demo-only-sentinel-pw');
    expect(raw).not.toContain(TEST_TOTP_SECRET);
    expect(raw).not.toContain('token');

    const json = JSON.parse(raw) as { accountKey: string; redirectTo: string };
    expect(json.accountKey).toBe('patient-meena');
    expect(json.redirectTo).toBe('/patient');

    expect(mockWriteAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'user-meena',
        action: 'demo.login',
        entity: 'demo:patient-meena',
        entityId: 'user-meena',
      })
    );

    // Exhaust 10/min login bucket on same IP
    let blockedStatus = 200;
    for (let i = 0; i < 12; i += 1) {
      const res = await demoLoginPost(makeDemoRequest({ accountKey: 'patient-meena' }, '198.51.100.7'));
      if (res.status === 429) {
        blockedStatus = 429;
        break;
      }
    }
    expect(blockedStatus).toBe(429);
  });

  it('upgrades doctor session to genuine AAL2 via server TOTP challenge so unchanged authenticateRequest() passes', async () => {
    const expectedCode = generateTotpCode(TEST_TOTP_SECRET);

    mockSignInWithPassword.mockImplementationOnce(async () => {
      sessionState.user = {
        id: 'auth-doc-a',
        email: 'doctor.anil@sehatsafe.example',
        app_metadata: {
          is_demo: true,
          demo_account_key: 'doctor-a',
          division: 'General Medicine · Rampur & Kishanpur',
        },
        last_sign_in_at: new Date().toISOString(),
      };
      sessionState.aal = 'aal1';
      return { data: { user: sessionState.user }, error: null };
    });

    mockUserMaybeSingle.mockResolvedValue({
      data: {
        id: 'user-doc-a',
        auth_id: 'auth-doc-a',
        role: 'doctor',
        full_name: 'Dr. Anil Verma',
        status: 'active',
        language: 'en',
      },
      error: null,
    });
    mockStaffMaybeSingle.mockResolvedValue({
      data: {
        village_ids: ['village-s6', 'village-s1'],
        verified_at: '2026-12-01T00:00:00Z',
      },
      error: null,
    });

    mockListFactors.mockResolvedValueOnce({
      data: { totp: [{ id: 'factor-doc-a', status: 'verified' }], all: [] },
      error: null,
    });
    mockChallenge.mockResolvedValueOnce({
      data: { id: 'challenge-doc-a' },
      error: null,
    });
    mockVerify.mockImplementationOnce(async ({ code }: { code: string }) => {
      expect(code).toMatch(/^\d{6}$/);
      expect(code).toBe(expectedCode);
      sessionState.aal = 'aal2';
      return { data: { access_token: 'mock-aal2' }, error: null };
    });

    const loginRes = await demoLoginPost(makeDemoRequest({ accountKey: 'doctor-a' }));
    expect(loginRes.status).toBe(200);
    const body = (await loginRes.json()) as { redirectTo: string; role: string };
    expect(body.role).toBe('doctor');
    expect(body.redirectTo).toBe('/doctor/queue');

    // Unchanged AAL2 guard passes without any MFA bypass
    const authCheck = await authenticateRequest();
    expect(authCheck.ok).toBe(true);
    if (authCheck.ok) {
      expect(authCheck.actor.aal).toBe('aal2');
      expect(authCheck.actor.role).toBe('doctor');
      expect(authCheck.actor.division).toBe('General Medicine · Rampur & Kishanpur');
    }

    // Confirm real AAL1 doctor session is STILL rejected by the unchanged guard
    sessionState.aal = 'aal1';
    const aal1Check = await authenticateRequest();
    expect(aal1Check).toEqual(expect.objectContaining({ ok: false, code: 'MFA_REQUIRED', status: 403 }));
  });

  it('produces idempotent relative-date seed data and enforces --confirm-demo-db', () => {
    expect(hasConfirmDemoDbFlag(['node', 'seed-demo.ts'])).toBe(false);
    expect(hasConfirmDemoDbFlag(['node', 'seed-demo.ts', '--confirm-demo-db'])).toBe(true);
    expect(extractTargetProjectHost('https://demo-proj.supabase.co')).toBe('demo-proj.supabase.co');

    const run1 = buildDemoClinicalSummary(Date.UTC(2026, 11, 17, 9, 0, 0));
    const run2 = buildDemoClinicalSummary(Date.UTC(2026, 11, 17, 9, 0, 0));
    const laterRun = buildDemoClinicalSummary(Date.UTC(2026, 11, 20, 9, 0, 0));

    expect(run1).toEqual(run2);
    expect(laterRun.patients).toEqual(run1.patients);
    expect(laterRun.recordIds).toEqual(run1.recordIds);
    expect(laterRun.generatedDate).toBe('2026-12-20');
    expect(laterRun.visitWindowStart).toBe('2026-12-05');

    const batches = buildDemoPharmacyBatches(Date.UTC(2026, 11, 17, 9, 0, 0));
    expect(batches.some((b) => b.quantity <= 5)).toBe(true);
    expect(batches.some((b) => b.expiryDate <= '2026-12-31')).toBe(true);

    // Safe UI cards never contain passwords or emails
    const uiCardsRaw = JSON.stringify(getSafeDemoAccountsForUi());
    expect(uiCardsRaw).not.toContain('@sehatsafe.example');
    expect(uiCardsRaw).not.toContain('password');

    // Every @sehatsafe.example account uses the fixed domain
    for (const acc of DEMO_ACCOUNTS) {
      expect(acc.email.endsWith('@sehatsafe.example')).toBe(true);
    }

    // Docs/DEMO_ACCOUNTS.md contains zero secrets or TOTP values
    const demoAccountsDoc = readFileSync(join(process.cwd(), 'docs', 'DEMO_ACCOUNTS.md'), 'utf8');
    expect(demoAccountsDoc).toContain('SS-RMP-0001');
    expect(demoAccountsDoc).not.toContain(TEST_TOTP_SECRET);
  });
});
