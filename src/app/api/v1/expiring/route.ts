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
  if (!hasAllowedRole(auth.actor, ['pharmacist'])) {
    return apiError('FORBIDDEN', 'Only verified pharmacists can view expiring stock', 403, requestId);
  }

  const url = new URL(request.url);
  const parsed = paginationQuerySchema.safeParse({
    page: url.searchParams.get('page') ?? 1,
    limit: url.searchParams.get('limit') ?? 50,
  });
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid pagination parameters', 400, requestId);
  }

  const days = Math.min(365, Math.max(1, Number(url.searchParams.get('days') ?? 60)));
  const cutoffIso = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const todayIso = new Date().toISOString().slice(0, 10);

  if (auth.actor.villageIds.length === 0) {
    return NextResponse.json({ items: [], days, page: parsed.data.page, limit: parsed.data.limit, total: 0 });
  }

  const admin = createAdminSupabaseClient();
  const { data: pharmacies } = await admin
    .schema('pharmacy')
    .from('pharmacies')
    .select('id, name')
    .in('village_id', auth.actor.villageIds);

  const pharmacyIds = (pharmacies ?? []).map((p) => p.id);
  if (pharmacyIds.length === 0) {
    return NextResponse.json({ items: [], days, page: parsed.data.page, limit: parsed.data.limit, total: 0 });
  }

  const { page, limit } = parsed.data;
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  const [batchesRes, medsRes] = await Promise.all([
    admin
      .schema('pharmacy')
      .from('batches')
      .select('*', { count: 'exact' })
      .in('pharmacy_id', pharmacyIds)
      .gt('quantity', 0)
      .lte('expiry_date', cutoffIso)
      .order('expiry_date', { ascending: true })
      .range(from, to),
    admin.schema('pharmacy').from('medicines').select('id, generic_name, strength, form'),
  ]);

  if (batchesRes.error) {
    return apiError('DB_ERROR', 'Unable to load expiring batches', 500, requestId);
  }

  const medMap = new Map((medsRes.data ?? []).map((m) => [m.id, m]));
  const phMap = new Map((pharmacies ?? []).map((p) => [p.id, p.name]));

  return NextResponse.json({
    days,
    items: (batchesRes.data ?? []).map((b) => {
      const med = medMap.get(b.medicine_id);
      return {
        id: b.id,
        pharmacyId: b.pharmacy_id,
        pharmacyName: phMap.get(b.pharmacy_id) ?? 'Pharmacy',
        medicineId: b.medicine_id,
        genericName: med?.generic_name ?? 'Medicine',
        strength: med?.strength ?? '',
        batchNo: b.batch_no,
        expiryDate: b.expiry_date,
        quantity: b.quantity,
        isExpired: b.expiry_date < todayIso,
      };
    }),
    page,
    limit,
    total: batchesRes.count ?? 0,
  });
}
