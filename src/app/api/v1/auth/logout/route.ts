import { NextResponse } from 'next/server';
import { checkRateLimit, rateLimitErrorResponse } from '@/lib/rate-limit';
import { apiError, createRequestId, extractClientIp, verifySameOrigin } from '@/lib/security';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export async function POST(request: Request) {
  const requestId = createRequestId();

  if (!verifySameOrigin(request)) {
    return apiError('CSRF_FORBIDDEN', 'Invalid request origin', 403, requestId);
  }

  const rl = await checkRateLimit('public', extractClientIp(request));
  if (!rl.allowed) {
    return rateLimitErrorResponse(rl, requestId);
  }

  const supabase = await createServerSupabaseClient();
  await supabase.auth.signOut();
  return NextResponse.json({ ok: true });
}
