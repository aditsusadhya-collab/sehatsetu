import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  registerSchema,
  staffVerifySchema,
  apiErrorSchema,
  createUploadUrlSchema,
  selfRegisterRoleSchema,
} from '@/lib/contracts';
import { BRAND } from '@/lib/brand';
import {
  getCopy,
  getOfflineSubmitErrorMessage,
  isDeviceOffline,
  OFFLINE_NOT_SAVED_MESSAGE,
} from '@/lib/i18n';
import {
  LIVE_POLLING_INTERVAL_MS,
  LIVE_POLLING_INTERVAL_SECONDS,
  startVisibilityAwarePolling,
  type VisibilityPollingTarget,
} from '@/lib/hooks/useLivePolling';
import { GET as healthGet } from '@/app/api/v1/health/route';
import { GET as readyGet } from '@/app/api/v1/health/ready/route';
import { buildCspHeader } from '@/lib/csp';
import { verifySameOrigin, apiError } from '@/lib/security';
import { checkRateLimit, resetRateLimitMemoryForTests } from '@/lib/rate-limit';

// Mock Supabase server/admin clients so we can test auth & role gates deterministically
const mockGetUser = vi.fn();
const mockGetAal = vi.fn();
const mockUserMaybeSingle = vi.fn();
const mockStaffMaybeSingle = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
      mfa: {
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
            maybeSingle: table === 'users' ? mockUserMaybeSingle : mockStaffMaybeSingle,
          }),
        }),
      }),
    }),
  })),
}));

import { authenticateRequest, hasAllowedRole } from '@/lib/auth';

describe('Zod contracts & API error shape', () => {
  it('blocks admin self-registration and enforces staff license numbers', () => {
    const adminAttempt = registerSchema.safeParse({
      email: 'attacker@example.com',
      password: 'Password123!',
      role: 'admin',
      fullName: 'Bad Actor',
      phone: '+919999999999',
    });
    expect(adminAttempt.success).toBe(false);

    const doctorWithoutLicense = registerSchema.safeParse({
      email: 'doc@example.com',
      password: 'Password123!',
      role: 'doctor',
      fullName: 'Dr. Test',
      phone: '+919999999999',
    });
    expect(doctorWithoutLicense.success).toBe(false);

    const validPatient = registerSchema.safeParse({
      email: 'patient@example.com',
      password: 'Password123!',
      role: 'patient',
      fullName: 'Asha Devi',
      phone: '+919999999999',
      villageId: '11111111-1111-4111-8111-111111111111',
    });
    expect(validPatient.success).toBe(true);
  });

  it('validates staff verification payloads and API error shape', async () => {
    const validVerify = staffVerifySchema.safeParse({
      status: 'active',
      villageIds: ['11111111-1111-4111-8111-111111111111'],
    });
    expect(validVerify.success).toBe(true);

    const res = apiError('FORBIDDEN', 'Denied', 403, 'req-123');
    const json = await res.json();
    expect(res.status).toBe(403);
    expect(apiErrorSchema.safeParse(json).success).toBe(true);
  });
});

describe('CSRF same-origin & rate limit checks', () => {
  it('rejects cross-origin state-changing requests with cookies', () => {
    const badReq = new Request('http://localhost:3000/api/v1/staff/1/verify', {
      method: 'PATCH',
      headers: {
        cookie: 'sb-session=abc',
        origin: 'https://evil.example',
        host: 'localhost:3000',
      },
    });
    expect(verifySameOrigin(badReq)).toBe(false);

    const goodReq = new Request('http://localhost:3000/api/v1/staff/1/verify', {
      method: 'PATCH',
      headers: {
        cookie: 'sb-session=abc',
        origin: 'http://localhost:3000',
        host: 'localhost:3000',
      },
    });
    expect(verifySameOrigin(goodReq)).toBe(true);
  });

  it('rate limits repeated requests to login bucket', async () => {
    const key = `test-ip-${Date.now()}`;
    let lastAllowed = true;
    for (let i = 0; i < 11; i++) {
      const res = await checkRateLimit('login', key);
      lastAllowed = res.allowed;
    }
    expect(lastAllowed).toBe(false);
  });
});

describe('Access control, staff approval, MFA & session timeout gates', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAal.mockResolvedValue({ data: { currentLevel: 'aal1' } });
  });

  it('rejects unauthenticated requests with 401', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });
    const res = await authenticateRequest();
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(401);
      expect(res.code).toBe('UNAUTHORIZED');
    }
  });

  it('blocks inactive/pending staff accounts from accessing operational portals', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'auth-hw', last_sign_in_at: new Date().toISOString() } },
      error: null,
    });
    mockUserMaybeSingle.mockResolvedValue({
      data: {
        id: 'user-hw',
        auth_id: 'auth-hw',
        role: 'health_worker',
        full_name: 'Pending Worker',
        status: 'pending',
        language: 'en',
      },
      error: null,
    });
    mockStaffMaybeSingle.mockResolvedValue({
      data: { village_ids: [], verified_at: null },
      error: null,
    });

    const res = await authenticateRequest();
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(403);
      expect(res.code).toBe('STAFF_PENDING_APPROVAL');
    }
  });

  it('requires AAL2 MFA for admin and doctor roles', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'auth-admin', last_sign_in_at: new Date().toISOString() } },
      error: null,
    });
    mockUserMaybeSingle.mockResolvedValue({
      data: {
        id: 'user-admin',
        auth_id: 'auth-admin',
        role: 'admin',
        full_name: 'Admin User',
        status: 'active',
        language: 'en',
      },
      error: null,
    });
    mockGetAal.mockResolvedValue({ data: { currentLevel: 'aal1' } });

    const blocked = await authenticateRequest();
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.status).toBe(403);
      expect(blocked.code).toBe('MFA_REQUIRED');
    }

    mockGetAal.mockResolvedValue({ data: { currentLevel: 'aal2' } });
    const allowed = await authenticateRequest();
    expect(allowed.ok).toBe(true);
    if (allowed.ok) {
      expect(hasAllowedRole(allowed.actor, ['admin'])).toBe(true);
      expect(hasAllowedRole(allowed.actor, ['doctor'])).toBe(false);
    }
  });

  it('rejects expired sessions exceeding 12 hours', async () => {
    const thirteenHoursAgo = new Date(Date.now() - 13 * 60 * 60 * 1000).toISOString();
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'auth-pat', last_sign_in_at: thirteenHoursAgo } },
      error: null,
    });
    const res = await authenticateRequest();
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(401);
      expect(res.code).toBe('SESSION_EXPIRED');
    }
  });
});

describe('Phase 1 security hardening (CSP, uploads, password policy, production fail-closed rate limit)', () => {
  it('excludes admin from self-registration and requires password complexity', () => {
    expect(selfRegisterRoleSchema.safeParse('admin').success).toBe(false);
    const weakPassword = registerSchema.safeParse({
      email: 'weak@example.com',
      password: 'password1',
      role: 'patient',
      fullName: 'Test Patient',
      phone: '9876543210',
      villageId: '11111111-1111-4111-8111-111111111111',
    });
    expect(weakPassword.success).toBe(false);
  });

  it('rejects mismatched or disallowed file extensions on upload-url requests', () => {
    const mismatched = createUploadUrlSchema.safeParse({
      patientId: '11111111-1111-4111-8111-111111111111',
      fileName: 'payload.html',
      declaredMime: 'image/png',
      sizeBytes: 1024,
    });
    expect(mismatched.success).toBe(false);

    const valid = createUploadUrlSchema.safeParse({
      patientId: '11111111-1111-4111-8111-111111111111',
      fileName: 'prescription.pdf',
      declaredMime: 'application/pdf',
      sizeBytes: 2048,
    });
    expect(valid.success).toBe(true);
  });

  it('builds strict nonce CSP in production and permits unsafe-eval only in dev', () => {
    const devCsp = buildCspHeader('test-nonce-123', true);
    expect(devCsp).toContain("'nonce-test-nonce-123'");
    expect(devCsp).toContain("'unsafe-eval'");
    expect(devCsp).not.toContain('fonts.googleapis.com');

    const prodCsp = buildCspHeader('prod-nonce-456', false);
    expect(prodCsp).toContain("'nonce-prod-nonce-456'");
    expect(prodCsp).toContain("'strict-dynamic'");
    expect(prodCsp).not.toContain("'unsafe-eval'");
    expect(prodCsp).not.toContain("script-src 'self' 'unsafe-inline'");
  });

  it('fails closed in production when Upstash Redis is missing on sensitive buckets', async () => {
    const origNodeEnv = process.env.NODE_ENV;
    const origVitest = process.env.VITEST;
    const origUrl = process.env.UPSTASH_REDIS_REST_URL;
    const origToken = process.env.UPSTASH_REDIS_REST_TOKEN;
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    try {
      (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
      delete process.env.VITEST;
      process.env.UPSTASH_REDIS_REST_URL = 'https://your-redis.upstash.io';
      process.env.UPSTASH_REDIS_REST_TOKEN = 'your-upstash-redis-token';
      resetRateLimitMemoryForTests();

      const blocked = await checkRateLimit('login', '198.51.100.10');
      expect(blocked.allowed).toBe(false);
      expect(blocked.unavailable).toBe(true);

      const publicBucket = await checkRateLimit('public', '198.51.100.10');
      expect(publicBucket.allowed).toBe(true);
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = origNodeEnv;
      process.env.VITEST = origVitest;
      if (origUrl !== undefined) process.env.UPSTASH_REDIS_REST_URL = origUrl;
      else delete process.env.UPSTASH_REDIS_REST_URL;
      if (origToken !== undefined) process.env.UPSTASH_REDIS_REST_TOKEN = origToken;
      else delete process.env.UPSTASH_REDIS_REST_TOKEN;
      resetRateLimitMemoryForTests();
      errSpy.mockRestore();
    }
  });

  it('uses centralized Sehat Safe brand constant across i18n and health endpoint', async () => {
    expect(BRAND.en).toBe('Sehat Safe');
    expect(BRAND.hi).toBe('सेहत सेफ़');
    expect(getCopy('en').brand).toBe('Sehat Safe');
    expect(getCopy('hi').brand).toBe('सेहत सेफ़');
    const healthRes = await healthGet();
    const healthJson = await healthRes.json();
    expect(healthJson.service).toBe('sehat-safe');
  });

  it('returns explicit non-queued message when offline submission fails (T9)', () => {
    expect(isDeviceOffline(false)).toBe(true);
    expect(isDeviceOffline(true)).toBe(false);
    expect(OFFLINE_NOT_SAVED_MESSAGE).toBe(
      'No connection. Your entry was not saved. Try again when you are online.'
    );
    const vitalsErr = getOfflineSubmitErrorMessage('Call 108 or 112 right away.');
    expect(vitalsErr).toContain(OFFLINE_NOT_SAVED_MESSAGE);
    expect(vitalsErr.toLowerCase()).not.toContain('queued');

    for (const relPath of [
      'src/app/patient/vitals/page.tsx',
      'src/app/patient/checkin/page.tsx',
      'src/app/patient/medicines/page.tsx',
    ]) {
      const src = readFileSync(join(process.cwd(), relPath), 'utf8');
      expect(src).toContain('getOfflineSubmitErrorMessage');
      expect(src).toContain('isDeviceOffline');
    }
  });

  it('has no remaining offline-first or works-without-internet overclaims in code or user docs (T9)', () => {
    function collectFiles(dir: string): string[] {
      const out: string[] = [];
      for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) {
          out.push(...collectFiles(full));
        } else if (/\.(ts|tsx|js|md)$/i.test(entry)) {
          out.push(full);
        }
      }
      return out;
    }

    const targets = [
      ...collectFiles(join(process.cwd(), 'src')),
      ...collectFiles(join(process.cwd(), 'public')),
      join(process.cwd(), 'README.md'),
      join(process.cwd(), 'docs', 'DEMO_SCRIPT.md'),
      join(process.cwd(), 'docs', 'DEPLOY.md'),
      join(process.cwd(), 'docs', 'PITCH_FACTS.md'),
    ];

    for (const file of targets) {
      const content = readFileSync(file, 'utf8');
      expect(content, `Unexpected "offline-first" claim in ${file}`).not.toMatch(/offline[- ]first/i);
      expect(content, `Unexpected "works without internet" claim in ${file}`).not.toMatch(
        /works?\s+without\s+internet/i
      );
    }

    const pitchFacts = readFileSync(join(process.cwd(), 'docs', 'PITCH_FACTS.md'), 'utf8');
    expect(pitchFacts).toContain('Offline queue for vitals and check-ins is the next build');
  });

  it('pauses polling when tab is hidden and refreshes on visibility using LIVE_POLLING_INTERVAL_MS (T10)', async () => {
    expect(LIVE_POLLING_INTERVAL_MS).toBe(15_000);
    expect(LIVE_POLLING_INTERVAL_SECONDS).toBe(15);

    vi.useFakeTimers();
    try {
      const listeners = new Set<() => void>();
      const fakeDoc: VisibilityPollingTarget = {
        visibilityState: 'visible',
        addEventListener: (_type, fn) => listeners.add(fn),
        removeEventListener: (_type, fn) => listeners.delete(fn),
      };
      const emitVisibility = (state: 'visible' | 'hidden') => {
        fakeDoc.visibilityState = state;
        for (const fn of listeners) fn();
      };

      const onPoll = vi.fn(async () => undefined);
      const onSync = vi.fn();

      const stop = startVisibilityAwarePolling({
        onPoll,
        targetDocument: fakeDoc,
        onSync,
      });

      // Interval equals LIVE_POLLING_INTERVAL_MS
      await vi.advanceTimersByTimeAsync(LIVE_POLLING_INTERVAL_MS - 1);
      expect(onPoll).toHaveBeenCalledTimes(0);

      await vi.advanceTimersByTimeAsync(1);
      expect(onPoll).toHaveBeenCalledTimes(1);
      expect(onSync).toHaveBeenCalledTimes(1);

      // Tab hidden: polling pauses
      emitVisibility('hidden');
      await vi.advanceTimersByTimeAsync(LIVE_POLLING_INTERVAL_MS * 3);
      expect(onPoll).toHaveBeenCalledTimes(1);

      // Tab becomes visible again: triggers refresh right away and resumes interval
      emitVisibility('visible');
      await Promise.resolve();
      expect(onPoll).toHaveBeenCalledTimes(2);

      await vi.advanceTimersByTimeAsync(LIVE_POLLING_INTERVAL_MS);
      expect(onPoll).toHaveBeenCalledTimes(3);

      stop();
      await vi.advanceTimersByTimeAsync(LIVE_POLLING_INTERVAL_MS * 2);
      expect(onPoll).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it('has no remaining immediately, instantly, or real-time claims in user-facing text and shows Updated label (T10)', () => {
    function collectFiles(dir: string): string[] {
      const out: string[] = [];
      for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) {
          out.push(...collectFiles(full));
        } else if (/\.(ts|tsx|md)$/i.test(entry)) {
          out.push(full);
        }
      }
      return out;
    }

    const userFacingFiles = [
      ...collectFiles(join(process.cwd(), 'src', 'app')),
      ...collectFiles(join(process.cwd(), 'src', 'components')),
      join(process.cwd(), 'src', 'lib', 'i18n.ts'),
      join(process.cwd(), 'README.md'),
      join(process.cwd(), 'docs', 'DEMO_SCRIPT.md'),
      join(process.cwd(), 'docs', 'DEPLOY.md'),
      join(process.cwd(), 'docs', 'PITCH_FACTS.md'),
    ];

    for (const file of userFacingFiles) {
      const content = readFileSync(file, 'utf8');
      expect(content, `Unexpected "immediately" in ${file}`).not.toMatch(/\bimmediately\b/i);
      expect(content, `Unexpected "instantly" in ${file}`).not.toMatch(/\binstantly\b/i);
      expect(content, `Unexpected "real-time" in ${file}`).not.toMatch(/\breal[- ]time\b/i);
    }

    for (const relPath of [
      'src/components/AlertsQueueView.tsx',
      'src/components/ReferralsBoardView.tsx',
      'src/app/pharmacy/deliveries/page.tsx',
      'src/app/pharmacy/expiry/page.tsx',
      'src/app/pharmacy/forecasts/page.tsx',
    ]) {
      const src = readFileSync(join(process.cwd(), relPath), 'utf8');
      expect(src).toContain('Updated {lastUpdatedLabel}');
      expect(src).not.toMatch(/useLivePolling\([^,]+,\s*\d+\)/);
    }
  });

  it('has zero user-visible old product names in src/ UI, i18n, prompts, and public/ (Phase 16)', () => {
    function collectFiles(dir: string): string[] {
      const out: string[] = [];
      for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) {
          out.push(...collectFiles(full));
        } else if (/\.(ts|tsx|js|svg|json)$/i.test(entry)) {
          out.push(full);
        }
      }
      return out;
    }

    const targets = [
      ...collectFiles(join(process.cwd(), 'src', 'app')),
      ...collectFiles(join(process.cwd(), 'src', 'components')),
      ...collectFiles(join(process.cwd(), 'src', 'lib', 'ai')),
      ...collectFiles(join(process.cwd(), 'public')),
      join(process.cwd(), 'src', 'lib', 'i18n.ts'),
      join(process.cwd(), 'src', 'lib', 'patient-i18n.ts'),
      join(process.cwd(), 'src', 'lib', 'brand.ts'),
    ];

    for (const file of targets) {
      const content = readFileSync(file, 'utf8');
      expect(content, `Unexpected old brand name in ${file}`).not.toMatch(
        /\b(?:SehatSetu|Sehat Setu|Sehaj Sev|Sehaj)\b|सहज सेव/
      );
    }
  });

  it('exposes rateLimit & notifications status in health/ready without leaking secret values (Phase 16)', async () => {
    const origLlm = process.env.LLM_API_KEY;
    const origTg = process.env.TELEGRAM_BOT_TOKEN;
    const origNotify = process.env.NOTIFY_PROVIDER;
    const origCron = process.env.CRON_SECRET;

    try {
      process.env.LLM_API_KEY = 'super-secret-llm-sentinel-999';
      process.env.TELEGRAM_BOT_TOKEN = '123456789:super-secret-telegram-sentinel';
      process.env.NOTIFY_PROVIDER = 'telegram';
      process.env.CRON_SECRET = 'super-secret-cron-sentinel-000000';

      const res = await readyGet(new Request('http://localhost:3000/api/v1/health/ready'));
      const raw = await res.text();
      const json = JSON.parse(raw) as {
        checks: {
          db: string;
          redis: string;
          rateLimit: { configured: boolean; mode: string };
          notifications: { configured: boolean; provider: string };
        };
      };

      expect(json.checks.rateLimit).toBeDefined();
      expect(typeof json.checks.rateLimit.configured).toBe('boolean');
      expect(json.checks.notifications).toEqual({ configured: true, provider: 'telegram' });

      expect(raw).not.toContain('super-secret-llm-sentinel-999');
      expect(raw).not.toContain('123456789:super-secret-telegram-sentinel');
      expect(raw).not.toContain('super-secret-cron-sentinel-000000');
    } finally {
      if (origLlm !== undefined) process.env.LLM_API_KEY = origLlm;
      else delete process.env.LLM_API_KEY;
      if (origTg !== undefined) process.env.TELEGRAM_BOT_TOKEN = origTg;
      else delete process.env.TELEGRAM_BOT_TOKEN;
      if (origNotify !== undefined) process.env.NOTIFY_PROVIDER = origNotify;
      else delete process.env.NOTIFY_PROVIDER;
      if (origCron !== undefined) process.env.CRON_SECRET = origCron;
      else delete process.env.CRON_SECRET;
    }
  });
});
