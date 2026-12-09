import { NextResponse } from 'next/server';
import { authenticateRequest, hasAllowedRole } from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit';
import { paginationQuerySchema } from '@/lib/contracts';
import { apiError, createRequestId, extractClientIp } from '@/lib/security';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

export async function GET(request: Request) {
  const requestId = createRequestId();
  const auth = await authenticateRequest();
  if (!auth.ok) {
    return apiError(auth.code, auth.message, auth.status, requestId);
  }
  if (!hasAllowedRole(auth.actor, ['doctor', 'health_worker'])) {
    return apiError('FORBIDDEN', 'Only doctors or health workers can view the visit queue', 403, requestId);
  }

  const url = new URL(request.url);
  const parsed = paginationQuerySchema.safeParse({
    page: url.searchParams.get('page') ?? 1,
    limit: url.searchParams.get('limit') ?? 30,
  });
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid pagination parameters', 400, requestId);
  }

  if (auth.actor.villageIds.length === 0) {
    return NextResponse.json({
      items: [],
      visits: [],
      page: parsed.data.page,
      limit: parsed.data.limit,
      total: 0,
    });
  }

  const admin = createAdminSupabaseClient();
  const since15Days = new Date(Date.now() - 15 * 24 * 60 * 60 * 1000).toISOString();

  const [patientsRes, villagesRes, visitsRes] = await Promise.all([
    admin
      .schema('core')
      .from('patients')
      .select('id, village_id, full_name, dob, sex, phone')
      .in('village_id', auth.actor.villageIds)
      .order('full_name', { ascending: true }),
    admin
      .schema('core')
      .from('villages')
      .select('id, name')
      .in('id', auth.actor.villageIds),
    admin
      .schema('clinical')
      .from('doctor_visits')
      .select('id, village_id, date, status')
      .in('village_id', auth.actor.villageIds)
      .is('deleted_at', null)
      .order('date', { ascending: true })
      .limit(10),
  ]);

  const patients = patientsRes.data ?? [];
  const patientIds = patients.map((p) => p.id);
  const villageMap = new Map((villagesRes.data ?? []).map((v) => [v.id, v.name]));

  const [alertsRes, appointmentsRes, vitalsRes] = patientIds.length
    ? await Promise.all([
        admin
          .schema('clinical')
          .from('alerts')
          .select('id, patient_id, severity, status')
          .in('patient_id', patientIds)
          .in('status', ['open', 'escalated'])
          .is('deleted_at', null),
        admin
          .schema('clinical')
          .from('appointments')
          .select('id, patient_id, visit_id, slot, status')
          .in('patient_id', patientIds)
          .in('status', ['booked', 'checked_in'])
          .is('deleted_at', null),
        admin
          .schema('clinical')
          .from('vitals')
          .select('id, patient_id')
          .in('patient_id', patientIds)
          .gte('measured_at', since15Days)
          .is('deleted_at', null),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];

  const openAlertsByPatient = new Map<string, { urgent: number; watch: number }>();
  for (const a of alertsRes.data ?? []) {
    const entry = openAlertsByPatient.get(a.patient_id) ?? { urgent: 0, watch: 0 };
    if (a.severity === 'urgent') entry.urgent += 1;
    else entry.watch += 1;
    openAlertsByPatient.set(a.patient_id, entry);
  }

  const apptByPatient = new Map((appointmentsRes.data ?? []).map((ap) => [ap.patient_id, ap]));
  const vitalsCountByPatient = new Map<string, number>();
  for (const v of vitalsRes.data ?? []) {
    vitalsCountByPatient.set(v.patient_id, (vitalsCountByPatient.get(v.patient_id) ?? 0) + 1);
  }

  const queueItems = patients.map((p) => {
    const alertCounts = openAlertsByPatient.get(p.id) ?? { urgent: 0, watch: 0 };
    const appt = apptByPatient.get(p.id);
    return {
      patientId: p.id,
      fullName: p.full_name ?? 'Unnamed Patient',
      villageId: p.village_id,
      villageName: villageMap.get(p.village_id) ?? 'Village',
      dob: p.dob,
      sex: p.sex,
      appointmentId: appt?.id ?? null,
      appointmentSlot: appt?.slot ?? null,
      appointmentStatus: appt?.status ?? null,
      urgentAlerts: alertCounts.urgent,
      watchAlerts: alertCounts.watch,
      recentVitals15d: vitalsCountByPatient.get(p.id) ?? 0,
    };
  });

  // Prioritize urgent alerts first, then booked appointments
  queueItems.sort((a, b) => {
    if (b.urgentAlerts !== a.urgentAlerts) return b.urgentAlerts - a.urgentAlerts;
    if (Boolean(b.appointmentId) !== Boolean(a.appointmentId)) return b.appointmentId ? 1 : -1;
    return a.fullName.localeCompare(b.fullName);
  });

  const { page, limit } = parsed.data;
  const start = (page - 1) * limit;
  const paged = queueItems.slice(start, start + limit);

  await writeAuditLog({
    actorId: auth.actor.userId,
    action: 'doctor.queue_viewed',
    entity: 'doctor_queue',
    ip: extractClientIp(request),
  });

  return NextResponse.json({
    items: paged,
    visits: (visitsRes.data ?? []).map((v) => ({
      id: v.id,
      villageId: v.village_id,
      villageName: villageMap.get(v.village_id) ?? 'Village',
      date: v.date,
      status: v.status,
    })),
    page,
    limit,
    total: queueItems.length,
  });
}
