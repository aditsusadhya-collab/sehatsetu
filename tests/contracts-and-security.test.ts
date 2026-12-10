import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  registerSchema,
  staffVerifySchema,
  apiErrorSchema,
  createUploadUrlSchema,
  selfRegisterRoleSchema,
} from '@/lib/contracts';
import { BRAND } from '@/lib/brand';
import { getCopy } from '@/lib/i18n';
import { GET as healthGet } from '@/app/api/v1/health/route';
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
});
