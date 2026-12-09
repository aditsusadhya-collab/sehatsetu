import { describe, it, expect, vi, beforeEach } from 'vitest';
import { registerSchema, staffVerifySchema, apiErrorSchema } from '@/lib/contracts';
import { verifySameOrigin, apiError } from '@/lib/security';
import { checkRateLimit } from '@/lib/rate-limit';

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
