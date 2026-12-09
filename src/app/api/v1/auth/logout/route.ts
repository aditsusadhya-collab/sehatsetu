import { NextResponse } from 'next/server';
import { apiError, createRequestId, verifySameOrigin } from '@/lib/security';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export async function POST(request: Request) {
  const requestId = createRequestId();

  if (!verifySameOrigin(request)) {
    return apiError('CSRF_FORBIDDEN', 'Invalid request origin', 403, requestId);
  }

  const supabase = await createServerSupabaseClient();
  await supabase.auth.signOut();
  return NextResponse.json({ ok: true });
}
