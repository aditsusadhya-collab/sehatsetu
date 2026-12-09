import { NextResponse } from 'next/server';
import { z } from 'zod';
import { authenticateRequest } from '@/lib/auth';
import { languageSchema } from '@/lib/contracts';
import { apiError, createRequestId, verifySameOrigin } from '@/lib/security';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

const bodySchema = z.object({
  language: languageSchema,
});

export async function PATCH(request: Request) {
  const requestId = createRequestId();
  if (!verifySameOrigin(request)) {
    return apiError('CSRF_FORBIDDEN', 'Invalid request origin', 403, requestId);
  }

  const auth = await authenticateRequest({ allowPendingStaff: true, skipMfaCheck: true });
  if (!auth.ok) {
    return apiError(auth.code, auth.message, auth.status, requestId);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError('INVALID_JSON', 'Request body must be valid JSON', 400, requestId);
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Language must be en or hi', 400, requestId);
  }

  const admin = createAdminSupabaseClient();
  const { error } = await admin
    .schema('core')
    .from('users')
    .update({ language: parsed.data.language })
    .eq('id', auth.actor.userId);

  if (error) {
    return apiError('DB_ERROR', 'Unable to update language preference', 500, requestId);
  }

  return NextResponse.json({ language: parsed.data.language });
}
