import type { createAdminSupabaseClient } from '@/lib/supabase/admin';
import type { NotifyRecipient, NotifyRecipientRole } from './types';

type AdminClient = ReturnType<typeof createAdminSupabaseClient>;

export function parseDemoNotifyRecipients(raw: string | undefined): Record<string, string> {
  if (!raw || !raw.trim()) {
    return {};
  }

  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const result: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === 'string' && value.trim().length > 0) {
        result[key.trim()] = value.trim();
      } else if (typeof value === 'number' && Number.isFinite(value)) {
        result[key.trim()] = String(value);
      }
    }
    return result;
  } catch {
    console.warn(
      JSON.stringify({
        ts: new Date().toISOString(),
        level: 'warn',
        code: 'NOTIFY_RECIPIENTS_INVALID_JSON',
      })
    );
    return {};
  }
}

export interface AlertRecipientCandidate {
  userId: string;
  role: NotifyRecipientRole;
  targetId: string | null;
}

/**
 * Resolves the verified active health worker(s) of the patient's village
 * and the patient's / village's active verified doctor(s), then maps each to
 * a delivery targetId via DEMO_NOTIFY_RECIPIENTS (userId takes precedence over role).
 */
export async function resolveAlertRecipients(
  admin: AdminClient,
  patientId: string,
  villageId: string,
  demoRecipients: Record<string, string>
): Promise<AlertRecipientCandidate[]> {
  const [staffRes, apptRes, visitRes] = await Promise.all([
    admin.schema('core').from('staff').select('user_id, village_ids, verified_at'),
    admin
      .schema('clinical')
      .from('appointments')
      .select('doctor_id, status')
      .eq('patient_id', patientId)
      .is('deleted_at', null),
    admin
      .schema('clinical')
      .from('doctor_visits')
      .select('doctor_id')
      .eq('village_id', villageId)
      .is('deleted_at', null),
  ]);

  const verifiedStaffByUserId = new Map<string, { villageIds: string[] }>();
  for (const row of staffRes.data ?? []) {
    if (row.verified_at && row.user_id) {
      verifiedStaffByUserId.set(row.user_id, {
        villageIds: Array.isArray(row.village_ids) ? row.village_ids : [],
      });
    }
  }

  const villageStaffUserIds = new Set<string>();
  for (const [userId, info] of verifiedStaffByUserId.entries()) {
    if (info.villageIds.includes(villageId)) {
      villageStaffUserIds.add(userId);
    }
  }

  const patientDoctorUserIds = new Set<string>();
  for (const appt of apptRes.data ?? []) {
    if (
      appt.doctor_id &&
      ['booked', 'checked_in', 'completed'].includes(String(appt.status ?? '')) &&
      verifiedStaffByUserId.has(appt.doctor_id)
    ) {
      patientDoctorUserIds.add(appt.doctor_id);
    }
  }
  for (const visit of visitRes.data ?? []) {
    if (visit.doctor_id && verifiedStaffByUserId.has(visit.doctor_id)) {
      patientDoctorUserIds.add(visit.doctor_id);
    }
  }

  const candidateUserIds = [...new Set([...villageStaffUserIds, ...patientDoctorUserIds])];
  if (candidateUserIds.length === 0) {
    return [];
  }

  const { data: users } = await admin
    .schema('core')
    .from('users')
    .select('id, role, status')
    .in('id', candidateUserIds)
    .eq('status', 'active');

  const recipients: AlertRecipientCandidate[] = [];
  const seenDeliveries = new Set<string>();

  for (const user of users ?? []) {
    if (user.role !== 'health_worker' && user.role !== 'doctor') {
      continue;
    }
    if (user.role === 'health_worker' && !villageStaffUserIds.has(user.id)) {
      continue;
    }
    if (
      user.role === 'doctor' &&
      !villageStaffUserIds.has(user.id) &&
      !patientDoctorUserIds.has(user.id)
    ) {
      continue;
    }

    const role: NotifyRecipientRole = user.role;
    const mappedTarget = demoRecipients[user.id] ?? demoRecipients[role] ?? null;
    const targetId =
      mappedTarget && !mappedTarget.includes('your-telegram-chat-id') ? mappedTarget : null;

    const dedupeKey = targetId ? `${role}:${targetId}` : `${role}:uid:${user.id}`;
    if (seenDeliveries.has(dedupeKey)) {
      continue;
    }
    seenDeliveries.add(dedupeKey);

    recipients.push({
      userId: user.id,
      role,
      targetId,
    });
  }

  return recipients;
}

export function filterDeliverableRecipients(
  candidates: AlertRecipientCandidate[]
): NotifyRecipient[] {
  return candidates.filter(
    (c): c is NotifyRecipient => typeof c.targetId === 'string' && c.targetId.length > 0
  );
}
