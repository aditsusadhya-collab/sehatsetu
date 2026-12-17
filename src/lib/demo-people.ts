import type { UserRole } from '@/types/database';
import {
  DEMO_EMAIL_DOMAIN,
  isEligibleDemoAuthUser,
  resolveDemoAccountByEmail,
} from '@/lib/demo-accounts';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

export type DemoPeopleQueryRole =
  | 'patient'
  | 'doctor'
  | 'health_worker'
  | 'pharmacy'
  | 'pharmacist'
  | 'admin';

export interface LiveDemoPersonCard {
  accountKey: string;
  displayName: string;
  role: UserRole;
  divisionOrVillage: string;
  code: string;
}

export function normalizeDemoQueryRole(rawRole: string | null | undefined): UserRole | null {
  if (!rawRole) return null;
  const norm = rawRole.trim().toLowerCase();
  if (norm === 'pharmacy' || norm === 'pharmacist') return 'pharmacist';
  if (norm === 'patient' || norm === 'doctor' || norm === 'health_worker' || norm === 'admin') {
    return norm;
  }
  return null;
}

export interface LiveDemoPeopleResult {
  host: string;
  counts: Record<UserRole, number>;
  people: LiveDemoPersonCard[];
}

/**
 * Queries live demo-flagged (@sehatsafe.example + app_metadata.is_demo === true)
 * users from Supabase using the service-role client. Returns only safe display fields.
 */
export async function fetchLiveDemoPeople(options?: {
  role?: UserRole;
}): Promise<LiveDemoPeopleResult> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const host = supabaseUrl ? new URL(supabaseUrl).host : 'unknown-host';
  const admin = createAdminSupabaseClient();

  const authUsers: Array<{
    id: string;
    email?: string;
    app_metadata?: Record<string, unknown>;
  }> = [];

  let page = 1;
  while (page <= 10) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) {
      throw new Error(`Unable to list auth users: ${error.message}`);
    }
    authUsers.push(...data.users);
    if (data.users.length < 200) break;
    page += 1;
  }

  const demoAuthUsers = authUsers.filter((u) =>
    isEligibleDemoAuthUser(u.email, u.app_metadata)
  );

  const counts: Record<UserRole, number> = {
    admin: 0,
    doctor: 0,
    health_worker: 0,
    pharmacist: 0,
    patient: 0,
  };

  if (demoAuthUsers.length === 0) {
    return { host, counts, people: [] };
  }

  const authIds = demoAuthUsers.map((u) => u.id);
  const { data: coreUsers, error: coreUsersErr } = await admin
    .schema('core')
    .from('users')
    .select('id, auth_id, role, full_name, status')
    .in('auth_id', authIds);

  if (coreUsersErr) {
    throw new Error(`Unable to query core.users: ${coreUsersErr.message}`);
  }

  const coreUserByAuthId = new Map((coreUsers ?? []).map((u) => [u.auth_id, u]));
  const userIds = (coreUsers ?? []).map((u) => u.id);

  const [patientsRes, villagesRes, staffRes] = userIds.length
    ? await Promise.all([
        admin
          .schema('core')
          .from('patients')
          .select('id, user_id, village_id, full_name')
          .in('user_id', userIds),
        admin.schema('core').from('villages').select('id, name'),
        admin
          .schema('core')
          .from('staff')
          .select('user_id, registration_no')
          .in('user_id', userIds),
      ])
    : [
        { data: [], error: null },
        { data: [], error: null },
        { data: [], error: null },
      ];

  if (patientsRes.error || villagesRes.error || staffRes.error) {
    throw new Error('Unable to query demo profile metadata tables');
  }

  const villageById = new Map((villagesRes.data ?? []).map((v) => [v.id, v.name]));
  const patientByUserId = new Map((patientsRes.data ?? []).map((p) => [p.user_id, p]));
  const staffByUserId = new Map((staffRes.data ?? []).map((s) => [s.user_id, s]));

  const people: LiveDemoPersonCard[] = [];

  for (const authUser of demoAuthUsers) {
    const email = authUser.email ?? '';
    if (!email.toLowerCase().endsWith(DEMO_EMAIL_DOMAIN)) continue;

    const coreUser = coreUserByAuthId.get(authUser.id);
    if (!coreUser || coreUser.status !== 'active') continue;

    if (coreUser.role in counts) {
      counts[coreUser.role as UserRole] += 1;
    }

    if (options?.role && coreUser.role !== options.role) {
      continue;
    }

    const appMeta = (authUser.app_metadata ?? {}) as Record<string, unknown>;
    const catalogSpec = resolveDemoAccountByEmail(email);

    const accountKey =
      typeof appMeta.demo_account_key === 'string' && appMeta.demo_account_key.trim().length > 0
        ? appMeta.demo_account_key.trim()
        : catalogSpec?.accountKey ?? `user-${coreUser.id.slice(0, 8)}`;

    const patient = patientByUserId.get(coreUser.id);
    const staff = staffByUserId.get(coreUser.id);

    const code =
      typeof appMeta.display_code === 'string' && appMeta.display_code.trim().length > 0
        ? appMeta.display_code.trim()
        : typeof appMeta.patient_code === 'string' && appMeta.patient_code.trim().length > 0
        ? appMeta.patient_code.trim()
        : catalogSpec?.displayCode ?? staff?.registration_no ?? coreUser.id.slice(0, 8).toUpperCase();

    const divisionOrVillage =
      typeof appMeta.division === 'string' && appMeta.division.trim().length > 0
        ? appMeta.division.trim()
        : patient
        ? villageById.get(patient.village_id) ?? catalogSpec?.divisionOrVillage ?? 'Village'
        : catalogSpec?.divisionOrVillage ?? coreUser.role;

    // Strict allowlisted public fields ONLY (never email, auth_id, password, or token)
    people.push({
      accountKey,
      displayName: coreUser.full_name,
      role: coreUser.role,
      divisionOrVillage,
      code,
    });
  }

  people.sort((a, b) => {
    if (a.role === 'patient' && b.role === 'patient') {
      const villageCmp = a.divisionOrVillage.localeCompare(b.divisionOrVillage, 'en', {
        sensitivity: 'base',
      });
      if (villageCmp !== 0) return villageCmp;
      return a.displayName.localeCompare(b.displayName, 'en', { sensitivity: 'base' });
    }
    if (a.role === 'doctor' && b.role === 'doctor') {
      return a.displayName.localeCompare(b.displayName, 'en', { sensitivity: 'base' });
    }
    return a.displayName.localeCompare(b.displayName, 'en', { sensitivity: 'base' });
  });

  return { host, counts, people };
}
