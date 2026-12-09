import { NextResponse } from 'next/server';
import { authenticateRequest, hasAllowedRole } from '@/lib/auth';
import { paginationQuerySchema } from '@/lib/contracts';
import { apiError, createRequestId } from '@/lib/security';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

export async function GET(request: Request) {
  const requestId = createRequestId();
  const auth = await authenticateRequest();
  if (!auth.ok) {
    return apiError(auth.code, auth.message, auth.status, requestId);
  }
  if (!hasAllowedRole(auth.actor, ['patient', 'health_worker', 'doctor', 'pharmacist'])) {
    return apiError('FORBIDDEN', 'Role cannot view medicine catalog', 403, requestId);
  }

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

  const admin = createAdminSupabaseClient();
  const conditionFilter = url.searchParams.get('condition')?.trim();

  let query = admin
    .schema('pharmacy')
    .from('medicines')
    .select(
      'id, generic_name, strength, form, condition_tag, unit_price_inr, market_price_inr, is_jan_aushadhi',
      { count: 'exact' }
    )
    .order('unit_price_inr', { ascending: true });

  if (conditionFilter) {
    query = query.ilike('condition_tag', `%${conditionFilter}%`);
  }

  const { data, count, error } = await query.range(from, to);

  if (error) {
    return apiError('DB_ERROR', 'Unable to load medicines', 500, requestId);
  }

  return NextResponse.json({
    items: (data ?? []).map((m) => ({
      id: m.id,
      genericName: m.generic_name,
      strength: m.strength,
      form: m.form,
      conditionTag: m.condition_tag,
      unitPriceInr: Number(m.unit_price_inr ?? 0),
      marketPriceInr: Number(m.market_price_inr ?? 0),
      isJanAushadhi: Boolean(m.is_jan_aushadhi),
    })),
    page,
    limit,
    total: count ?? 0,
  });
}
