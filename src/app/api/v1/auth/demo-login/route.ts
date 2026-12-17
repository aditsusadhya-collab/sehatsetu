import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  isDemoModeEnabled,
  isEligibleDemoAuthUser,
  resolveDemoAccountByKey,
} from '@/lib/demo-accounts';
import { checkRateLimit, rateLimitErrorResponse } from '@/lib/rate-limit';
import {
  apiError,
  createRequestId,
  extractClientIp,
  logOperationalEvent,
  verifySameOrigin,
} from '@/lib/security';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { writeAuditLog } from '@/lib/audit';
import { generateTotpCode, parseDemoTotpSecretsMap } from '@/lib/totp';

const demoLoginSchema = z
  .object({
    accountKey: z.string().trim().min(1).max(64),
  })
  .strict();

export async function POST(request: Request) {
  const requestId = createRequestId();

  if (!isDemoModeEnabled()) {
    return apiError('NOT_FOUND', 'Demo sign-in is disabled', 404, requestId);
  }

  if (!verifySameOrigin(request)) {
    return apiError('CSRF_FORBIDDEN', 'Invalid request origin', 403, requestId);
  }

  const ip = extractClientIp(request);
  const rl = await checkRateLimit('login', ip);
  if (!rl.allowed) {
    return rateLimitErrorResponse(rl, requestId, 'Too many demo login attempts. Please wait a minute.');
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError('INVALID_JSON', 'Request body must be valid JSON', 400, requestId);
  }

  const parsed = demoLoginSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      'VALIDATION_ERROR',
      'Provide a valid demo accountKey (emails and passwords are not accepted)',
      400,
      requestId
    );
  }

  const account = resolveDemoAccountByKey(parsed.data.accountKey);
  if (!account) {
    return apiError('UNKNOWN_DEMO_ACCOUNT', 'Requested demo account is not whitelisted', 403, requestId);
  }

  const demoPassword =
    process.env.DEMO_LOGIN_PASSWORD?.trim() || process.env.SEED_DEFAULT_PASSWORD?.trim() || '';
  if (!demoPassword) {
    logOperationalEvent({
      level: 'warn',
      code: 'DEMO_LOGIN_NOT_CONFIGURED',
      requestId,
      route: '/api/v1/auth/demo-login',
    });
    return apiError('DEMO_NOT_CONFIGURED', 'Demo credentials are not configured on the server', 503, requestId);
  }

  const supabase = await createServerSupabaseClient();
  const { data: authData, error: signInError } = await supabase.auth.signInWithPassword({
    email: account.email,
    password: demoPassword,
  });

  if (signInError || !authData.user) {
    logOperationalEvent({
      level: 'warn',
      code: 'DEMO_LOGIN_FAILED',
      requestId,
      route: '/api/v1/auth/demo-login',
    });
    return apiError('DEMO_LOGIN_FAILED', 'Unable to start demo session', 401, requestId);
  }

  if (!isEligibleDemoAuthUser(authData.user.email, authData.user.app_metadata)) {
    await supabase.auth.signOut();
    return apiError(
      'DEMO_ACCOUNT_NOT_ELIGIBLE',
      'Account is not flagged as a @sehatsafe.example demo user',
      403,
      requestId
    );
  }

  const admin = createAdminSupabaseClient();
  const { data: profile } = await admin
    .schema('core')
    .from('users')
    .select('id, role, status, language')
    .eq('auth_id', authData.user.id)
    .maybeSingle();

  if (!profile || profile.role !== account.role || profile.status !== 'active') {
    await supabase.auth.signOut();
    return apiError('DEMO_ACCOUNT_UNAVAILABLE', 'Demo profile is not active', 403, requestId);
  }

  // Doctors & admin keep mandatory TOTP MFA: complete the real server-side TOTP challenge to reach aal2.
  if (profile.role === 'doctor' || profile.role === 'admin') {
    const secretsMap = parseDemoTotpSecretsMap(process.env.DEMO_TOTP_SECRETS);
    const totpSecret = secretsMap[account.accountKey];
    if (!totpSecret) {
      await supabase.auth.signOut();
      return apiError(
        'DEMO_TOTP_NOT_CONFIGURED',
        'Demo TOTP secret missing for MFA role; run npm run seed:demo -- --confirm-demo-db',
        503,
        requestId
      );
    }

    const { data: factorsData, error: factorsError } = await supabase.auth.mfa.listFactors();
    const verifiedTotp = factorsData?.totp?.find((f) => f.status === 'verified');
    if (factorsError || !verifiedTotp) {
      await supabase.auth.signOut();
      return apiError(
        'DEMO_MFA_FACTOR_MISSING',
        'Demo TOTP factor not enrolled; run npm run seed:demo -- --confirm-demo-db',
        503,
        requestId
      );
    }

    let totpCode: string;
    try {
      totpCode = generateTotpCode(totpSecret);
    } catch {
      await supabase.auth.signOut();
      return apiError('DEMO_TOTP_INVALID', 'Invalid server demo TOTP secret format', 503, requestId);
    }

    const { data: challengeData, error: challengeError } = await supabase.auth.mfa.challenge({
      factorId: verifiedTotp.id,
    });
    if (challengeError || !challengeData?.id) {
      await supabase.auth.signOut();
      return apiError('DEMO_MFA_CHALLENGE_FAILED', 'Unable to start demo MFA challenge', 401, requestId);
    }

    const { error: verifyError } = await supabase.auth.mfa.verify({
      factorId: verifiedTotp.id,
      challengeId: challengeData.id,
      code: totpCode,
    });
    if (verifyError) {
      await supabase.auth.signOut();
      return apiError('DEMO_MFA_VERIFY_FAILED', 'Demo TOTP verification failed', 401, requestId);
    }

    const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aalData?.currentLevel !== 'aal2') {
      await supabase.auth.signOut();
      return apiError('MFA_REQUIRED', 'Unable to verify AAL2 assurance level for demo session', 403, requestId);
    }
  }

  await writeAuditLog({
    actorId: profile.id,
    action: 'demo.login',
    entity: `demo:${account.accountKey}`,
    entityId: profile.id,
    ip,
  });

  return NextResponse.json({
    accountKey: account.accountKey,
    userId: profile.id,
    role: profile.role,
    status: profile.status,
    language: profile.language,
    redirectTo: account.redirectTo,
  });
}
