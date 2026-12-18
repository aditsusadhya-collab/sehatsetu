import type { Json, UserRole, UserStatus } from '@/types/database';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

export const SESSION_MAX_AGE_MS = 12 * 60 * 60 * 1000; // 12 hours

export interface AuthenticatedActor {
  authId: string;
  userId: string;
  role: UserRole;
  status: UserStatus;
  fullName: string;
  language: 'en' | 'hi';
  villageIds: string[];
  staffVerifiedAt: string | null;
  aal: 'aal1' | 'aal2' | null;
  division?: string | null;
  displayCode?: string | null;
  patientCode?: string | null;
}

export type AuthCheckResult =
  | { ok: true; actor: AuthenticatedActor }
  | { ok: false; code: string; message: string; status: number };

const STAFF_ROLES: ReadonlySet<UserRole> = new Set(['health_worker', 'doctor', 'pharmacist']);
const MFA_REQUIRED_ROLES: ReadonlySet<UserRole> = new Set(['admin', 'doctor']);

/**
 * Validates the authenticated session, user activation status, staff approval,
 * session timeout, and MFA assurance level (AAL2 required for admin and doctor).
 */
export async function authenticateRequest(options?: {
  allowPendingStaff?: boolean;
  skipMfaCheck?: boolean;
}): Promise<AuthCheckResult> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user: authUser },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !authUser) {
    return {
      ok: false,
      code: 'UNAUTHORIZED',
      message: 'Authentication required',
      status: 401,
    };
  }

  if (authUser.last_sign_in_at) {
    const signInMs = Date.parse(authUser.last_sign_in_at);
    if (!Number.isNaN(signInMs) && Date.now() - signInMs > SESSION_MAX_AGE_MS) {
      return {
        ok: false,
        code: 'SESSION_EXPIRED',
        message: 'Session timed out. Please sign in again.',
        status: 401,
      };
    }
  }

  const admin = createAdminSupabaseClient();
  const { data: userRow, error: userError } = await admin
    .schema('core')
    .from('users')
    .select('id, auth_id, role, full_name, status, language')
    .eq('auth_id', authUser.id)
    .maybeSingle();

  if (userError || !userRow) {
    return {
      ok: false,
      code: 'PROFILE_NOT_FOUND',
      message: 'User profile not found',
      status: 403,
    };
  }

  let villageIds: string[] = [];
  let staffVerifiedAt: string | null = null;

  if (STAFF_ROLES.has(userRow.role)) {
    const { data: staffRow } = await admin
      .schema('core')
      .from('staff')
      .select('village_ids, verified_at')
      .eq('user_id', userRow.id)
      .maybeSingle();

    villageIds = staffRow?.village_ids ?? [];
    staffVerifiedAt = staffRow?.verified_at ?? null;
  }

  if (userRow.status === 'suspended') {
    return {
      ok: false,
      code: 'ACCOUNT_SUSPENDED',
      message: 'Account is suspended',
      status: 403,
    };
  }

  if (userRow.status !== 'active') {
    if (!options?.allowPendingStaff) {
      return {
        ok: false,
        code: 'STAFF_PENDING_APPROVAL',
        message: 'Staff account is inactive until approved by an administrator',
        status: 403,
      };
    }
  }

  if (STAFF_ROLES.has(userRow.role) && !staffVerifiedAt && !options?.allowPendingStaff) {
    return {
      ok: false,
      code: 'STAFF_PENDING_APPROVAL',
      message: 'Staff account is awaiting admin verification',
      status: 403,
    };
  }

  let aal: 'aal1' | 'aal2' | null = null;
  const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  aal = (aalData?.currentLevel as 'aal1' | 'aal2' | null) ?? null;

  if (!options?.skipMfaCheck && MFA_REQUIRED_ROLES.has(userRow.role) && aal !== 'aal2') {
    return {
      ok: false,
      code: 'MFA_REQUIRED',
      message: 'Multi-factor authentication is required for this role',
      status: 403,
    };
  }

  const appMeta = (authUser.app_metadata ?? {}) as Record<string, unknown>;
  const division = typeof appMeta.division === 'string' ? appMeta.division : null;
  const patientCode = typeof appMeta.patient_code === 'string' ? appMeta.patient_code : null;
  const displayCode =
    typeof appMeta.display_code === 'string' ? appMeta.display_code : patientCode;

  return {
    ok: true,
    actor: {
      authId: authUser.id,
      userId: userRow.id,
      role: userRow.role,
      status: userRow.status,
      fullName: userRow.full_name,
      language: userRow.language,
      villageIds,
      staffVerifiedAt,
      aal,
      division,
      displayCode,
      patientCode,
    },
  };
}

export function hasAllowedRole(actor: AuthenticatedActor, allowedRoles: readonly UserRole[]): boolean {
  return allowedRoles.includes(actor.role);
}

/**
 * Checks whether an Idempotency-Key was already processed for this actor and route.
 */
export async function checkIdempotency(
  key: string | null,
  route: string,
  actorId: string
): Promise<{ statusCode: number; responseJson: unknown } | null> {
  if (!key) return null;

  const admin = createAdminSupabaseClient();
  const { data } = await admin
    .schema('ops')
    .from('idempotency_keys')
    .select('status_code, response_json, expires_at')
    .eq('key', key)
    .eq('route', route)
    .eq('actor_id', actorId)
    .maybeSingle();

  if (!data) return null;
  if (Date.parse(data.expires_at) < Date.now()) return null;

  return {
    statusCode: data.status_code,
    responseJson: data.response_json,
  };
}

export async function storeIdempotency(
  key: string | null,
  route: string,
  actorId: string,
  statusCode: number,
  responseJson: unknown
): Promise<void> {
  if (!key) return;

  const admin = createAdminSupabaseClient();
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  await admin
    .schema('ops')
    .from('idempotency_keys')
    .upsert(
      {
        key,
        route,
        actor_id: actorId,
        status_code: statusCode,
        response_json: responseJson as Json,
        expires_at: expiresAt,
      },
      { onConflict: 'key,route,actor_id' }
    );
}
