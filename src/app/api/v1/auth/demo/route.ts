import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  DEMO_WHITELISTED_ROLES,
  isDemoModeEnabled,
  isWhitelistedDemoRole,
  resolveDemoAccount,
} from '@/lib/demo-login';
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

const demoLoginSchema = z.object({
  role: z.enum(DEMO_WHITELISTED_ROLES),
});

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

  const rawRole =
    typeof body === 'object' && body !== null && 'role' in body
      ? String((body as { role: unknown }).role)
      : '';

  if (rawRole === 'doctor' || rawRole === 'admin') {
    return apiError(
      'DEMO_ROLE_FORBIDDEN',
      'Doctor and administrator accounts require regular password and TOTP sign-in',
      403,
      requestId
    );
  }

  const parsed = demoLoginSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Unsupported demo role', 400, requestId);
  }

  const account = resolveDemoAccount(parsed.data.role);
  if (!account) {
    return apiError('VALIDATION_ERROR', 'Unsupported demo role', 400, requestId);
  }

  const demoPassword =
    process.env.DEMO_LOGIN_PASSWORD?.trim() || process.env.SEED_DEFAULT_PASSWORD?.trim() || '';
  if (!demoPassword) {
    logOperationalEvent({
      level: 'warn',
      code: 'DEMO_LOGIN_NOT_CONFIGURED',
      requestId,
      route: '/api/v1/auth/demo',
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
      route: '/api/v1/auth/demo',
    });
    return apiError('DEMO_LOGIN_FAILED', 'Unable to start demo session', 401, requestId);
  }

  const admin = createAdminSupabaseClient();
  const { data: profile } = await admin
    .schema('core')
    .from('users')
    .select('id, role, status, language')
    .eq('auth_id', authData.user.id)
    .maybeSingle();

  if (!profile || !isWhitelistedDemoRole(profile.role) || profile.status !== 'active') {
    await supabase.auth.signOut();
    return apiError('DEMO_ROLE_FORBIDDEN', 'Demo account unavailable', 403, requestId);
  }

  await writeAuditLog({
    actorId: profile.id,
    action: 'auth.demo_login',
    entity: 'user',
    entityId: profile.id,
    ip,
  });

  return NextResponse.json({
    userId: profile.id,
    role: profile.role,
    status: profile.status,
    language: profile.language,
    redirectTo: account.redirectTo,
  });
}
