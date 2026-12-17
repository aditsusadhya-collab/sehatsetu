import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockAdminState, mockListUsers, mockSchema } = vi.hoisted(() => {
  const state = {
    failDb: false,
    authUsers: [] as Array<{
      id: string;
      email: string;
      app_metadata?: Record<string, unknown>;
    }>,
    coreUsers: [] as Array<{
      id: string;
      auth_id: string;
      role: string;
      full_name: string;
      status: string;
    }>,
    patients: [] as Array<{
      id: string;
      user_id: string;
      village_id: string;
      full_name: string;
    }>,
    villages: [] as Array<{ id: string; name: string }>,
    staff: [] as Array<{ user_id: string; registration_no: string }>,
  };

  return {
    mockAdminState: state,
    mockListUsers: vi.fn(async () => {
      if (state.failDb) {
        return { data: null, error: { message: 'connection refused' } };
      }
      return { data: { users: state.authUsers }, error: null };
    }),
    mockSchema: vi.fn(() => ({
      from: (table: string) => ({
        select: () => {
          if (table === 'villages') {
            return Promise.resolve({ data: state.villages, error: null });
          }
          return {
            in: async () => {
              if (table === 'users') return { data: state.coreUsers, error: null };
              if (table === 'patients') return { data: state.patients, error: null };
              if (table === 'staff') return { data: state.staff, error: null };
              return { data: [], error: null };
            },
          };
        },
      }),
    })),
  };
});

vi.mock('@/lib/supabase/admin', () => ({
  createAdminSupabaseClient: vi.fn(() => ({
    auth: {
      admin: {
        listUsers: mockListUsers,
      },
    },
    schema: mockSchema,
  })),
}));

import { GET as demoPeopleGet } from '@/app/api/v1/auth/demo-people/route';
import { resetRateLimitMemoryForTests } from '@/lib/rate-limit';

describe('Demo People API (/api/v1/auth/demo-people)', () => {
  const origDemoMode = process.env.DEMO_MODE;

  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimitMemoryForTests();
    process.env.DEMO_MODE = 'true';
    mockAdminState.failDb = false;
    mockAdminState.villages = [
      { id: 'v-rmp', name: 'Rampur' },
      { id: 'v-ksp', name: 'Kishanpur' },
    ];
    mockAdminState.authUsers = [
      {
        id: 'auth-real-user-1',
        email: 'real.doctor@gmail.com',
        app_metadata: { is_demo: false },
      },
      {
        id: 'auth-unflagged-demo-domain',
        email: 'unflagged@sehatsafe.example',
        app_metadata: {},
      },
      {
        id: 'auth-doc-b',
        email: 'doctor.kavita@sehatsafe.example',
        app_metadata: {
          is_demo: true,
          demo_account_key: 'doctor-b',
          division: 'Cardiology · Chandanpur & Suryapur',
          display_code: 'DR-CD-002',
        },
      },
      {
        id: 'auth-doc-a',
        email: 'doctor.anil@sehatsafe.example',
        app_metadata: {
          is_demo: true,
          demo_account_key: 'doctor-a',
          division: 'General Medicine · Rampur & Kishanpur',
          display_code: 'DR-GM-001',
        },
      },
      {
        id: 'auth-pat-meena',
        email: 'meena.patient@sehatsafe.example',
        app_metadata: {
          is_demo: true,
          demo_account_key: 'patient-meena',
          division: 'Rampur',
          display_code: 'SS-RMP-0001',
          patient_code: 'SS-RMP-0001',
        },
      },
      {
        id: 'auth-pat-adreesha',
        email: 'adreesha.patient@sehatsafe.example',
        app_metadata: {
          is_demo: true,
          demo_account_key: 'patient-adreesha',
          division: 'Kishanpur',
          display_code: 'SS-KSP-0003',
          patient_code: 'SS-KSP-0003',
        },
      },
      {
        id: 'auth-pharm-rampur',
        email: 'pharmacist.rampur@sehatsafe.example',
        app_metadata: {
          is_demo: true,
          demo_account_key: 'pharmacist-rampur',
          division: 'Rampur Gram Pharmacy',
          display_code: 'PH-RMP-001',
        },
      },
    ];
    mockAdminState.coreUsers = [
      { id: 'u-real', auth_id: 'auth-real-user-1', role: 'doctor', full_name: 'Dr. Real', status: 'active' },
      { id: 'u-unflag', auth_id: 'auth-unflagged-demo-domain', role: 'doctor', full_name: 'Dr. Unflagged', status: 'active' },
      { id: 'u-doc-b', auth_id: 'auth-doc-b', role: 'doctor', full_name: 'Dr. Kavita Rao', status: 'active' },
      { id: 'u-doc-a', auth_id: 'auth-doc-a', role: 'doctor', full_name: 'Dr. Anil Verma', status: 'active' },
      { id: 'u-pat-m', auth_id: 'auth-pat-meena', role: 'patient', full_name: 'Meena Devi', status: 'active' },
      { id: 'u-pat-a', auth_id: 'auth-pat-adreesha', role: 'patient', full_name: 'Adreesha Das', status: 'active' },
      { id: 'u-pharm', auth_id: 'auth-pharm-rampur', role: 'pharmacist', full_name: 'Rampur Pharmacist', status: 'active' },
    ];
    mockAdminState.patients = [
      { id: 'p-m', user_id: 'u-pat-m', village_id: 'v-rmp', full_name: 'Meena Devi' },
      { id: 'p-a', user_id: 'u-pat-a', village_id: 'v-ksp', full_name: 'Adreesha Das' },
    ];
    mockAdminState.staff = [
      { user_id: 'u-doc-a', registration_no: 'UPMC-51001' },
      { user_id: 'u-doc-b', registration_no: 'UPMC-51002' },
    ];
  });

  afterEach(() => {
    if (origDemoMode !== undefined) process.env.DEMO_MODE = origDemoMode;
    else delete process.env.DEMO_MODE;
  });

  it('returns 404 when DEMO_MODE is off', async () => {
    delete process.env.DEMO_MODE;
    const resOff = await demoPeopleGet(
      new Request('http://localhost:3000/api/v1/auth/demo-people?role=doctor')
    );
    expect(resOff.status).toBe(404);

    process.env.DEMO_MODE = 'false';
    const resFalse = await demoPeopleGet(
      new Request('http://localhost:3000/api/v1/auth/demo-people?role=patient')
    );
    expect(resFalse.status).toBe(404);
  });

  it('returns only demo-flagged accounts, only 5 safe fields, and never exposes emails, passwords, or tokens', async () => {
    const res = await demoPeopleGet(
      new Request('http://localhost:3000/api/v1/auth/demo-people?role=doctor')
    );
    expect(res.status).toBe(200);
    const raw = await res.text();

    // Never leaks email, real user, unflagged user, password, token, or secret
    expect(raw).not.toContain('@sehatsafe.example');
    expect(raw).not.toContain('@gmail.com');
    expect(raw).not.toContain('Dr. Real');
    expect(raw).not.toContain('Dr. Unflagged');
    expect(raw).not.toContain('password');
    expect(raw).not.toContain('token');
    expect(raw).not.toContain('secret');
    expect(raw).not.toContain('auth-doc');

    const json = JSON.parse(raw) as { items: Array<Record<string, unknown>> };
    expect(json.items).toHaveLength(2);
    // Sorted alphabetically by doctor name (Doctor A then Doctor B)
    expect(json.items[0]).toEqual({
      accountKey: 'doctor-a',
      displayName: 'Dr. Anil Verma',
      role: 'doctor',
      divisionOrVillage: 'General Medicine · Rampur & Kishanpur',
      code: 'DR-GM-001',
    });
    expect(json.items[1]).toEqual({
      accountKey: 'doctor-b',
      displayName: 'Dr. Kavita Rao',
      role: 'doctor',
      divisionOrVillage: 'Cardiology · Chandanpur & Suryapur',
      code: 'DR-CD-002',
    });
  });

  it('sorts patients by village then name and supports role=pharmacy alias', async () => {
    const patRes = await demoPeopleGet(
      new Request('http://localhost:3000/api/v1/auth/demo-people?role=patient')
    );
    expect(patRes.status).toBe(200);
    const patJson = (await patRes.json()) as {
      items: Array<{ displayName: string; divisionOrVillage: string; code: string }>;
    };
    expect(patJson.items.map((p) => p.divisionOrVillage)).toEqual(['Kishanpur', 'Rampur']);
    expect(patJson.items[0]?.displayName).toBe('Adreesha Das');
    expect(patJson.items[0]?.code).toBe('SS-KSP-0003');

    const pharmRes = await demoPeopleGet(
      new Request('http://localhost:3000/api/v1/auth/demo-people?role=pharmacy')
    );
    expect(pharmRes.status).toBe(200);
    const pharmJson = (await pharmRes.json()) as { items: Array<{ code: string }> };
    expect(pharmJson.items[0]?.code).toBe('PH-RMP-001');
  });

  it('shows "Demo data not found. Run the seed." on empty database and 503 when database fails', async () => {
    mockAdminState.authUsers = [];
    const emptyRes = await demoPeopleGet(
      new Request('http://localhost:3000/api/v1/auth/demo-people?role=patient')
    );
    expect(emptyRes.status).toBe(200);
    const emptyJson = (await emptyRes.json()) as { items: unknown[]; message: string };
    expect(emptyJson.items).toEqual([]);
    expect(emptyJson.message).toBe('Demo data not found. Run the seed.');

    mockAdminState.failDb = true;
    const dbErrRes = await demoPeopleGet(
      new Request('http://localhost:3000/api/v1/auth/demo-people?role=patient')
    );
    expect(dbErrRes.status).toBe(503);
    const dbErrJson = (await dbErrRes.json()) as { message: string };
    expect(dbErrJson.message).toBe('Demo data not found. Run the seed.');
  });
});
