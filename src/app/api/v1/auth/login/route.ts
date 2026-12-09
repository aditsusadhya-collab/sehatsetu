import { NextResponse } from 'next/server';
import { loginSchema } from '@/lib/contracts';
import { checkRateLimit, rateLimitErrorResponse } from '@/lib/rate-limit';
import { apiError, createRequestId, extractClientIp, logOperationalEvent, verifySameOrigin } from '@/lib/security';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { writeAuditLog } from '@/lib/audit';

export async function POST(request: Request) {
  const requestId = createRequestId();

  if (!verifySameOrigin(request)) {
    return apiError('CSRF_FORBIDDEN', 'Invalid request origin', 403, requestId);
  }

  const ip = extractClientIp(request);
  const rl = await checkRateLimit('login', ip);
  if (!rl.allowed) {
    return rateLimitErrorResponse(rl, requestId, 'Too many login attempts. Please wait a minute.');
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError('INVALID_JSON', 'Request body must be valid JSON', 400, requestId);
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Enter a valid email and password', 400, requestId);
  }

  const supabase = await createServerSupabaseClient();
  const { data: authData, error: signInError } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (signInError || !authData.user) {
    logOperationalEvent({
      level: 'warn',
      code: 'LOGIN_FAILED',
      requestId,
      route: '/api/v1/auth/login',
    });
    return apiError('INVALID_CREDENTIALS', 'Invalid email or password', 401, requestId);
  }

  const admin = createAdminSupabaseClient();
  const { data: profile } = await admin
    .schema('core')
    .from('users')
    .select('id, role, status, language')
    .eq('auth_id', authData.user.id)
    .maybeSingle();

  if (!profile) {
    await supabase.auth.signOut();
    return apiError('PROFILE_NOT_FOUND', 'User profile not found', 403, requestId);
  }

  const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const mfaRequired =
    (profile.role === 'admin' || profile.role === 'doctor') &&
    aalData?.currentLevel !== 'aal2';

  await writeAuditLog({
    actorId: profile.id,
    action: 'auth.login',
    entity: 'user',
    entityId: profile.id,
    ip,
  });

  return NextResponse.json({
    userId: profile.id,
    role: profile.role,
    status: profile.status,
    language: profile.language,
    mfaRequired,
  });
}
