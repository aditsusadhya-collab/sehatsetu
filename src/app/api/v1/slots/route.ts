import { NextResponse } from 'next/server';
import { authenticateRequest, hasAllowedRole } from '@/lib/auth';
import { getTodayIstIso } from '@/lib/date';
import { apiError, createRequestId } from '@/lib/security';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

// Generate 30-minute visit slots from 09:00 to 12:30 UTC (representing local camp hours)
const SLOT_HOURS = ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00', '12:30'];

export async function GET(request: Request) {
  const requestId = createRequestId();
  const auth = await authenticateRequest();
  if (!auth.ok) {
    return apiError(auth.code, auth.message, auth.status, requestId);
  }
  if (!hasAllowedRole(auth.actor, ['patient', 'health_worker', 'doctor'])) {
    return apiError('FORBIDDEN', 'Role cannot view appointment slots', 403, requestId);
  }

  const admin = createAdminSupabaseClient();
  const url = new URL(request.url);
  let villageIds: string[] = [];

  if (auth.actor.role === 'patient') {
    const { data: pat } = await admin
      .schema('core')
      .from('patients')
      .select('village_id')
      .eq('user_id', auth.actor.userId)
      .maybeSingle();
    if (pat) villageIds = [pat.village_id];
  } else {
    const reqVillage = url.searchParams.get('villageId');
    villageIds =
      reqVillage && auth.actor.villageIds.includes(reqVillage)
        ? [reqVillage]
        : auth.actor.villageIds;
  }

  if (villageIds.length === 0) {
    return NextResponse.json({ items: [] });
  }

  const todayIso = getTodayIstIso();
  const { data: visits, error } = await admin
    .schema('clinical')
    .from('doctor_visits')
    .select('id, village_id, doctor_id, date, status')
    .in('village_id', villageIds)
    .in('status', ['scheduled', 'in_progress'])
    .gte('date', todayIso)
    .is('deleted_at', null)
    .order('date', { ascending: true })
    .limit(10);

  if (error) {
    return apiError('DB_ERROR', 'Unable to load doctor visit slots', 500, requestId);
  }

  const visitIds = (visits ?? []).map((v) => v.id);
  const [bookedRes, villagesRes] = await Promise.all([
    visitIds.length
      ? admin
          .schema('clinical')
          .from('appointments')
          .select('visit_id, slot')
          .in('visit_id', visitIds)
          .in('status', ['booked', 'checked_in'])
          .is('deleted_at', null)
      : Promise.resolve({ data: [] }),
    admin.schema('core').from('villages').select('id, name').in('id', villageIds),
  ]);

  const bookedSet = new Set(
    (bookedRes.data ?? []).map((b) => `${b.visit_id}:${new Date(b.slot).toISOString()}`)
  );
  const villageMap = new Map((villagesRes.data ?? []).map((v) => [v.id, v.name]));

  const items = [];
  for (const visit of visits ?? []) {
    for (const hhmm of SLOT_HOURS) {
      const slotIso = new Date(`${visit.date}T${hhmm}:00.000Z`).toISOString();
      if (!bookedSet.has(`${visit.id}:${slotIso}`)) {
        items.push({
          visitId: visit.id,
          villageId: visit.village_id,
          villageName: villageMap.get(visit.village_id) ?? 'Village',
          date: visit.date,
          slot: slotIso,
          label: `${visit.date} ${hhmm}`,
        });
      }
    }
  }

  return NextResponse.json({ items });
}
