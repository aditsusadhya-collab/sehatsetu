import { NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit';
import { paginationQuerySchema } from '@/lib/contracts';
import { resolveAuthorizedPatient } from '@/lib/patient-access';
import { apiError, createRequestId, extractClientIp } from '@/lib/security';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

export async function GET(request: Request) {
  const requestId = createRequestId();
  const auth = await authenticateRequest();
  if (!auth.ok) {
    return apiError(auth.code, auth.message, auth.status, requestId);
  }

  const url = new URL(request.url);
  const parsed = paginationQuerySchema.safeParse({
    page: url.searchParams.get('page') ?? 1,
    limit: url.searchParams.get('limit') ?? 30,
  });
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid pagination parameters', 400, requestId);
  }

  const admin = createAdminSupabaseClient();
  let patientId = url.searchParams.get('patientId');
  if (!patientId && auth.actor.role === 'patient') {
    const { data: own } = await admin
      .schema('core')
      .from('patients')
      .select('id')
      .eq('user_id', auth.actor.userId)
      .maybeSingle();
    patientId = own?.id ?? null;
  }

  if (!patientId) {
    return apiError('PATIENT_NOT_FOUND', 'Patient record not found', 404, requestId);
  }

  const access = await resolveAuthorizedPatient(auth.actor, patientId);
  if (!access.ok) {
    return apiError(access.code, access.message, access.status, requestId);
  }

  const { data: prescriptions } = await admin
    .schema('clinical')
    .from('prescriptions')
    .select('id, status')
    .eq('patient_id', patientId)
    .eq('status', 'active')
    .is('deleted_at', null);

  const rxIds = (prescriptions ?? []).map((r) => r.id);
  if (rxIds.length === 0) {
    return NextResponse.json({
      patientId,
      items: [],
      page: parsed.data.page,
      limit: parsed.data.limit,
      total: 0,
    });
  }

  const [itemsRes, medsRes] = await Promise.all([
    admin
      .schema('clinical')
      .from('prescription_items')
      .select('id, prescription_id, medicine_id, dose, times_per_day, instructions')
      .in('prescription_id', rxIds)
      .is('deleted_at', null),
    admin.schema('pharmacy').from('medicines').select('id, generic_name, strength, form'),
  ]);

  const rxItems = itemsRes.data ?? [];
  const itemIds = rxItems.map((i) => i.id);
  if (itemIds.length === 0) {
    return NextResponse.json({
      patientId,
      items: [],
      page: parsed.data.page,
      limit: parsed.data.limit,
      total: 0,
    });
  }

  const { page, limit } = parsed.data;
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  const { data: logs, count, error } = await admin
    .schema('clinical')
    .from('dose_logs')
    .select('id, item_id, due_at, status', { count: 'exact' })
    .in('item_id', itemIds)
    .is('deleted_at', null)
    .order('due_at', { ascending: true })
    .range(from, to);

  if (error) {
    return apiError('DB_ERROR', 'Unable to load medicine reminders', 500, requestId);
  }

  const itemMap = new Map(rxItems.map((i) => [i.id, i]));
  const medMap = new Map((medsRes.data ?? []).map((m) => [m.id, m]));

  await writeAuditLog({
    actorId: auth.actor.userId,
    action: 'reminders.viewed',
    entity: 'patient',
    entityId: patientId,
    ip: extractClientIp(request),
  });

  return NextResponse.json({
    patientId,
    items: (logs ?? []).map((l) => {
      const rxItem = itemMap.get(l.item_id);
      const med = rxItem ? medMap.get(rxItem.medicine_id) : undefined;
      return {
        doseLogId: l.id,
        itemId: l.item_id,
        medicineName: med ? `${med.generic_name} ${med.strength}` : 'Medicine',
        form: med?.form ?? '',
        dose: rxItem?.dose ?? '',
        instructions: rxItem?.instructions ?? '',
        dueAt: l.due_at,
        status: l.status,
      };
    }),
    page,
    limit,
    total: count ?? 0,
  });
}
