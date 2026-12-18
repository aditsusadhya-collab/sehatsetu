import { NextResponse } from 'next/server';
import { writeAuditLog } from '@/lib/audit';
import { registerSchema } from '@/lib/contracts';
import { checkRateLimit, rateLimitErrorResponse } from '@/lib/rate-limit';
import { apiError, createRequestId, extractClientIp, logOperationalEvent, verifySameOrigin } from '@/lib/security';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';

function isAlreadyRegisteredAuthError(err: { message?: string; code?: string } | null): boolean {
  if (!err) return false;
  const code = (err.code ?? '').toLowerCase();
  const msg = (err.message ?? '').toLowerCase();
  return (
    code === 'email_exists' ||
    code === 'user_already_exists' ||
    msg.includes('already been registered') ||
    msg.includes('already exists') ||
    msg.includes('already registered')
  );
}

export async function POST(request: Request) {
  const requestId = createRequestId();

  if (!verifySameOrigin(request)) {
    return apiError('CSRF_FORBIDDEN', 'Invalid request origin', 403, requestId);
  }

  const ip = extractClientIp(request);
  const rl = await checkRateLimit('register', ip);
  if (!rl.allowed) {
    return rateLimitErrorResponse(
      rl,
      requestId,
      'Too many registration attempts. Please try again shortly.'
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError('INVALID_JSON', 'Request body must be valid JSON', 400, requestId);
  }

  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    const firstMessage = parsed.error.issues[0]?.message ?? 'Invalid registration data';
    return apiError('VALIDATION_ERROR', firstMessage, 400, requestId);
  }

  const input = parsed.data;
  const admin = createAdminSupabaseClient();

  if (input.villageId) {
    const { data: village } = await admin
      .schema('core')
      .from('villages')
      .select('id')
      .eq('id', input.villageId)
      .maybeSingle();

    if (!village) {
      return apiError('VILLAGE_NOT_FOUND', 'Selected village does not exist', 400, requestId);
    }
  }

  const { data: createdAuth, error: authCreateError } = await admin.auth.admin.createUser({
    email: input.email,
    password: input.password,
    email_confirm: true,
  });

  if (authCreateError || !createdAuth.user) {
    // If the person is already registered and entered matching credentials, sign in cleanly without overwriting the account
    if (isAlreadyRegisteredAuthError(authCreateError)) {
      const supabase = await createServerSupabaseClient();
      const { data: signInData, error: signInErr } = await supabase.auth.signInWithPassword({
        email: input.email,
        password: input.password,
      });

      if (!signInErr && signInData.user) {
        const { data: existingProfile } = await admin
          .schema('core')
          .from('users')
          .select('id, role, status, language')
          .eq('auth_id', signInData.user.id)
          .maybeSingle();

        if (!existingProfile) {
          await supabase.auth.signOut();
          return apiError(
            'PROFILE_NOT_FOUND',
            'Account exists but profile setup is incomplete. Please contact clinic admin.',
            403,
            requestId
          );
        }

        if (existingProfile.status === 'suspended') {
          await supabase.auth.signOut();
          return apiError(
            'ACCOUNT_SUSPENDED',
            'Your account is suspended. Please contact your clinic administrator.',
            403,
            requestId
          );
        }

        let patientId: string | null = null;
        let staffId: string | null = null;
        if (existingProfile.role === 'patient') {
          const { data: pat } = await admin
            .schema('core')
            .from('patients')
            .select('id')
            .eq('user_id', existingProfile.id)
            .maybeSingle();
          patientId = pat?.id ?? null;
        } else if (existingProfile.role !== 'admin') {
          const { data: st } = await admin
            .schema('core')
            .from('staff')
            .select('id')
            .eq('user_id', existingProfile.id)
            .maybeSingle();
          staffId = st?.id ?? null;
        }

        const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
        const mfaRequired =
          (existingProfile.role === 'admin' || existingProfile.role === 'doctor') &&
          aalData?.currentLevel !== 'aal2';

        await writeAuditLog({
          actorId: existingProfile.id,
          action: 'auth.login',
          entity: 'user',
          entityId: existingProfile.id,
          ip,
        });

        return NextResponse.json(
          {
            userId: existingProfile.id,
            role: existingProfile.role,
            status: existingProfile.status,
            patientId,
            staffId,
            mfaRequired,
            existingAccountSignedIn: true,
          },
          { status: 200 }
        );
      }

      return apiError(
        'AUTH_CREATE_FAILED',
        'An account with this email is already registered. Please sign in with your password.',
        400,
        requestId
      );
    }

    return apiError(
      'AUTH_CREATE_FAILED',
      'Unable to complete account registration with those details',
      400,
      requestId
    );
  }

  const { data: profileRows, error: rpcError } = await admin
    .schema('core')
    .rpc('register_account_profile', {
      p_auth_id: createdAuth.user.id,
      p_role: input.role,
      p_full_name: input.fullName,
      p_phone: input.phone,
      p_language: input.language,
      p_village_id: input.villageId ?? null,
      p_dob: input.dob ?? null,
      p_sex: input.sex ?? null,
      p_blood_group: input.bloodGroup ?? null,
      p_emergency_contact: input.emergencyContact ?? null,
      p_registration_no: input.registrationNo ?? null,
      p_ip: ip,
    });

  if (rpcError || !profileRows || profileRows.length === 0) {
    await admin.auth.admin.deleteUser(createdAuth.user.id);
    logOperationalEvent({
      level: 'error',
      code: 'REGISTER_RPC_FAILED',
      requestId,
      route: '/api/v1/auth/register',
    });
    return apiError('REGISTRATION_FAILED', 'Unable to complete account registration', 500, requestId);
  }

  const profile = profileRows[0]!;
  logOperationalEvent({
    level: 'info',
    code: 'REGISTER_SUCCESS',
    requestId,
    route: '/api/v1/auth/register',
    actorRole: profile.role,
  });

  return NextResponse.json(
    {
      userId: profile.user_id,
      role: profile.role,
      status: profile.status,
      patientId: profile.patient_id,
      staffId: profile.staff_id,
    },
    { status: 201 }
  );
}
