import { NextResponse } from 'next/server';
import { getTodayIstIso } from '@/lib/date';
import { checkRateLimit, rateLimitErrorResponse } from '@/lib/rate-limit';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { apiError, createRequestId, extractClientIp } from '@/lib/security';

export async function GET(request: Request) {
  const requestId = createRequestId();
  const rl = await checkRateLimit('public', extractClientIp(request));
  if (!rl.allowed) {
    return rateLimitErrorResponse(rl, requestId);
  }
  try {
    const admin = createAdminSupabaseClient();
    const todayIso = getTodayIstIso();

    const [villagesRes, pharmaciesRes, visitsRes] = await Promise.all([
      admin
        .schema('core')
        .from('villages')
        .select('id, name, district, state')
        .order('name', { ascending: true })
        .limit(12),
      admin.schema('pharmacy').from('pharmacies').select('id, village_id, name'),
      admin
        .schema('clinical')
        .from('doctor_visits')
        .select('village_id, date, status')
        .in('status', ['scheduled', 'in_progress'])
        .gte('date', todayIso)
        .is('deleted_at', null)
        .order('date', { ascending: true }),
    ]);

    if (villagesRes.error) {
      return apiError('DB_ERROR', 'Unable to load village map', 500, requestId);
    }

    const pharmacyByVillage = new Map<string, string>();
    for (const ph of pharmaciesRes.data ?? []) {
      if (!pharmacyByVillage.has(ph.village_id)) {
        pharmacyByVillage.set(ph.village_id, ph.name);
      }
    }

    const nextVisitByVillage = new Map<string, string>();
    for (const v of visitsRes.data ?? []) {
      if (!nextVisitByVillage.has(v.village_id)) {
        nextVisitByVillage.set(v.village_id, v.date);
      }
    }

    const items = (villagesRes.data ?? []).map((v, idx) => ({
      id: v.id,
      sectorCode: `S-${idx + 1}`,
      name: v.name,
      district: v.district,
      state: v.state,
      pharmacyName: pharmacyByVillage.get(v.id) ?? null,
      nextVisitDate: nextVisitByVillage.get(v.id) ?? null,
    }));

    return NextResponse.json({ items, requestId });
  } catch {
    return apiError('INTERNAL_ERROR', 'Unable to load village cluster map', 500, requestId);
  }
}
