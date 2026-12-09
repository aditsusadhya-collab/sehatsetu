import { NextResponse } from 'next/server';
import { registerSchema } from '@/lib/contracts';
import { checkRateLimit } from '@/lib/rate-limit';
import { apiError, createRequestId, extractClientIp, logOperationalEvent, verifySameOrigin } from '@/lib/security';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

export async function POST(request: Request) {
  const requestId = createRequestId();

  if (!verifySameOrigin(request)) {
    return apiError('CSRF_FORBIDDEN', 'Invalid request origin', 403, requestId);
  }

  const ip = extractClientIp(request);
  const rl = await checkRateLimit('register', ip);
  if (!rl.allowed) {
    return apiError('RATE_LIMITED', 'Too many registration attempts. Please try again shortly.', 429, requestId);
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
    const message =
      authCreateError?.message?.toLowerCase().includes('already')
        ? 'An account with this email already exists'
        : 'Unable to create authentication account';
    return apiError('AUTH_CREATE_FAILED', message, 400, requestId);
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
