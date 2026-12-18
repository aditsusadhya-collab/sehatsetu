import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockCreateUser,
  mockDeleteUser,
  mockSignInWithPassword,
  mockSignOut,
  mockGetAal,
  mockAdminFrom,
  mockWriteAuditLog,
} = vi.hoisted(() => ({
  mockCreateUser: vi.fn(),
  mockDeleteUser: vi.fn(),
  mockSignInWithPassword: vi.fn(),
  mockSignOut: vi.fn(),
  mockGetAal: vi.fn(),
  mockAdminFrom: vi.fn(),
  mockWriteAuditLog: vi.fn(),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminSupabaseClient: vi.fn(() => ({
    auth: {
      admin: {
        createUser: mockCreateUser,
        deleteUser: mockDeleteUser,
      },
    },
    schema: () => ({
      from: mockAdminFrom,
      rpc: vi.fn(),
    }),
  })),
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(async () => ({
    auth: {
      signInWithPassword: mockSignInWithPassword,
      signOut: mockSignOut,
      mfa: {
        getAuthenticatorAssuranceLevel: mockGetAal,
      },
    },
  })),
}));

vi.mock('@/lib/audit', () => ({
  writeAuditLog: mockWriteAuditLog,
}));

import { POST as registerPost } from '@/app/api/v1/auth/register/route';
import { resetRateLimitMemoryForTests } from '@/lib/rate-limit';

function makeRegisterRequest(body: Record<string, unknown>) {
  return new Request('http://localhost:3000/api/v1/auth/register', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      host: 'localhost:3000',
      origin: 'http://localhost:3000',
    },
    body: JSON.stringify(body),
  });
}

describe('Registration with existing registered user credentials', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimitMemoryForTests();
    mockGetAal.mockResolvedValue({ data: { currentLevel: 'aal1' } });
    mockAdminFrom.mockImplementation((table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => {
            if (table === 'villages') return { data: { id: '11111111-1111-4111-8111-111111111111' } };
            if (table === 'users') {
              return {
                data: {
                  id: 'user-meena',
                  role: 'patient',
                  status: 'active',
                  language: 'hi',
                },
              };
            }
            if (table === 'patients') return { data: { id: 'patient-meena' } };
            return { data: null };
          },
        }),
      }),
    }));
  });

  it('signs in cleanly when an existing registered user submits right credentials on /register', async () => {
    mockCreateUser.mockResolvedValueOnce({
      data: { user: null },
      error: { message: 'A user with this email address has already been registered', code: 'email_exists' },
    });
    mockSignInWithPassword.mockResolvedValueOnce({
      data: { user: { id: 'auth-meena' } },
      error: null,
    });

    const res = await registerPost(
      makeRegisterRequest({
        email: 'meena.patient@sehatsafe.example',
        password: 'ValidPassword1',
        role: 'patient',
        fullName: 'Meena Devi',
        phone: '+919000001011',
        villageId: '11111111-1111-4111-8111-111111111111',
      })
    );

    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      existingAccountSignedIn: boolean;
      role: string;
      status: string;
      patientId: string;
    };
    expect(json.existingAccountSignedIn).toBe(true);
    expect(json.role).toBe('patient');
    expect(json.status).toBe('active');
    expect(json.patientId).toBe('patient-meena');
    expect(mockWriteAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ actorId: 'user-meena', action: 'auth.login' })
    );
  });

  it('returns clear error and refuses takeover when existing email is paired with wrong password', async () => {
    mockCreateUser.mockResolvedValueOnce({
      data: { user: null },
      error: { message: 'A user with this email address has already been registered', code: 'email_exists' },
    });
    mockSignInWithPassword.mockResolvedValueOnce({
      data: { user: null },
      error: { message: 'Invalid login credentials' },
    });

    const res = await registerPost(
      makeRegisterRequest({
        email: 'meena.patient@sehatsafe.example',
        password: 'WrongPassword1',
        role: 'patient',
        fullName: 'Meena Devi',
        phone: '+919000001011',
        villageId: '11111111-1111-4111-8111-111111111111',
      })
    );

    expect(res.status).toBe(400);
    const json = (await res.json()) as { code: string; message: string };
    expect(json.code).toBe('AUTH_CREATE_FAILED');
    expect(json.message).toContain('already registered');
  });
});
