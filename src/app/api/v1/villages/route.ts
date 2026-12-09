import { NextResponse } from 'next/server';
import { z } from 'zod';
import { checkRateLimit, rateLimitErrorResponse } from '@/lib/rate-limit';
import { apiError, createRequestId, extractClientIp } from '@/lib/security';
import { createServerSupabaseClient } from '@/lib/supabase/server';

const villagesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(25).default(20),
});

export async function GET(request: Request) {
  const requestId = createRequestId();
  const rl = await checkRateLimit('public', extractClientIp(request));
  if (!rl.allowed) {
    return rateLimitErrorResponse(rl, requestId);
  }

  const url = new URL(request.url);
  const parsed = villagesQuerySchema.safeParse({
    page: url.searchParams.get('page') ?? 1,
    limit: url.searchParams.get('limit') ?? 20,
  });

  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid pagination parameters', 400, requestId);
  }

  const { page, limit } = parsed.data;
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  try {
    const supabase = await createServerSupabaseClient();
    const { data, count, error } = await supabase
      .schema('core')
      .from('villages')
      .select('id, name, district, state', { count: 'exact' })
      .order('name', { ascending: true })
      .range(from, to);

    if (error) {
      return apiError('DB_ERROR', 'Unable to load villages', 500, requestId);
    }

    return NextResponse.json({
      items: data ?? [],
      page,
      limit,
      total: count ?? 0,
    });
  } catch {
    return apiError('INTERNAL_ERROR', 'Unexpected server error', 500, requestId);
  }
}
