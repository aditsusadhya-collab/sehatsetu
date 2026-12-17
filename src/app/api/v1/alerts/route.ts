import { NextResponse } from 'next/server';
import { authenticateRequest, hasAllowedRole } from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit';
import { paginationQuerySchema } from '@/lib/contracts';
import { parseNotifyAuditMetadata } from '@/lib/notify';
import { apiError, createRequestId, extractClientIp } from '@/lib/security';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

export async function GET(request: Request) {
  const requestId = createRequestId();
  const auth = await authenticateRequest();
  if (!auth.ok) {
    return apiError(auth.code, auth.message, auth.status, requestId);
  }

  if (!hasAllowedRole(auth.actor, ['patient', 'health_worker', 'doctor'])) {
    return apiError('FORBIDDEN', 'Role cannot access clinical alerts', 403, requestId);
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
  let patientRows: Array<{ id: string; full_name: string | null; village_id: string }> = [];

  if (auth.actor.role === 'patient') {
    const { data } = await admin
      .schema('core')
      .from('patients')
      .select('id, full_name, village_id')
      .eq('user_id', auth.actor.userId);
    patientRows = data ?? [];
  } else {
    if (auth.actor.villageIds.length === 0) {
      return NextResponse.json({ items: [], page: parsed.data.page, limit: parsed.data.limit, total: 0 });
    }
    const { data } = await admin
      .schema('core')
      .from('patients')
      .select('id, full_name, village_id')
      .in('village_id', auth.actor.villageIds);
    patientRows = data ?? [];
  }

  const patientIds = patientRows.map((p) => p.id);
  if (patientIds.length === 0) {
    return NextResponse.json({ items: [], page: parsed.data.page, limit: parsed.data.limit, total: 0 });
  }

  const patientMap = new Map(patientRows.map((p) => [p.id, p]));
  const ALLOWED_STATUSES = ['open', 'acknowledged', 'escalated', 'resolved'] as const;
  type AlertStatus = (typeof ALLOWED_STATUSES)[number];
  const statusFilter = (url.searchParams.get('status')?.split(',') ?? []).filter(
    (s): s is AlertStatus => (ALLOWED_STATUSES as readonly string[]).includes(s)
  );
  const { page, limit } = parsed.data;
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  let query = admin
    .schema('clinical')
    .from('alerts')
    .select('*', { count: 'exact' })
    .in('patient_id', patientIds)
    .is('deleted_at', null)
    .order('created_at', { ascending: false });

  if (statusFilter.length > 0) {
    query = query.in('status', statusFilter);
  }

  const { data: alerts, count, error } = await query.range(from, to);
  if (error) {
    return apiError('DB_ERROR', 'Unable to load alerts', 500, requestId);
  }

  const alertIds = (alerts ?? []).map((a) => a.id);
  const notificationByAlertId = new Map<
    string,
    { status: 'sent' | 'failed'; channel: string | null; at: string }
  >();

  if (alertIds.length > 0) {
    const { data: notifyLogs } = await admin
      .schema('ops')
      .from('audit_log')
      .select('entity_id, action, ip, at')
      .eq('entity', 'alert')
      .in('entity_id', alertIds)
      .in('action', ['alert.notify.sent', 'alert.notify.failed'])
      .order('at', { ascending: false });

    for (const log of notifyLogs ?? []) {
      if (!log.entity_id || notificationByAlertId.has(log.entity_id)) continue;
      const meta = parseNotifyAuditMetadata(log.ip);
      notificationByAlertId.set(log.entity_id, {
        status: log.action === 'alert.notify.sent' ? 'sent' : 'failed',
        channel: meta.channel,
        at: log.at,
      });
    }
  }

  await writeAuditLog({
    actorId: auth.actor.userId,
    action: 'alerts.viewed',
    entity: 'alert',
    ip: extractClientIp(request),
  });

  return NextResponse.json({
    items: (alerts ?? []).map((a) => ({
      id: a.id,
      patientId: a.patient_id,
      patientName: patientMap.get(a.patient_id)?.full_name ?? 'Unnamed Patient',
      severity: a.severity,
      reason: a.reason,
      status: a.status,
      acknowledgedBy: a.acknowledged_by,
      acknowledgedAt: a.acknowledged_at,
      resolutionNote: a.resolution_note,
      resolvedAt: a.resolved_at,
      escalatedAt: a.escalated_at,
      createdAt: a.created_at,
      notification: notificationByAlertId.get(a.id) ?? null,
    })),
    page,
    limit,
    total: count ?? 0,
  });
}
