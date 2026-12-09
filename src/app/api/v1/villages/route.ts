import { NextResponse } from 'next/server';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { paginationQuerySchema } from '@/lib/contracts';
import { apiError, createRequestId } from '@/lib/security';

export async function GET(request: Request) {
  const requestId = createRequestId();
  const url = new URL(request.url);
  const parsed = paginationQuerySchema.safeParse({
    page: url.searchParams.get('page') ?? 1,
    limit: url.searchParams.get('limit') ?? 50,
  });

  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid pagination parameters', 400, requestId);
  }

  const { page, limit } = parsed.data;
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  try {
    const admin = createAdminSupabaseClient();
    const { data, count, error } = await admin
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
