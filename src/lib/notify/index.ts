import type { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { deriveReadingWithUnit, formatAlertNotificationText } from './message';
import { getAlertEscalationMinutes } from '@/lib/clinical/alerts';
import {
  filterDeliverableRecipients,
  parseDemoNotifyRecipients,
  resolveAlertRecipients,
} from './recipients';
import { StubNotifyProvider } from './stub';
import { TelegramNotifyProvider } from './telegram';
import type { AlertNotifyEvent, NotifyChannel, NotifyProvider } from './types';
import { WhatsAppCloudNotifyProvider } from './whatsapp';

export * from './types';
export * from './message';
export * from './recipients';

type AdminClient = ReturnType<typeof createAdminSupabaseClient>;

export function getNotifyProviderName(
  env: Record<string, string | undefined> = process.env
): NotifyChannel | 'unconfigured' {
  const configured = env.NOTIFY_PROVIDER?.trim().toLowerCase();
  if (configured === 'telegram' || configured === 'whatsapp_cloud' || configured === 'stub') {
    return configured;
  }
  if (env.VITEST || env.NODE_ENV === 'test') {
    return 'stub';
  }
  return 'unconfigured';
}

export function getNotifyProvider(
  env: Record<string, string | undefined> = process.env
): NotifyProvider | null {
  const name = getNotifyProviderName(env);
  if (name === 'telegram') {
    return new TelegramNotifyProvider(env.TELEGRAM_BOT_TOKEN);
  }
  if (name === 'whatsapp_cloud') {
    return new WhatsAppCloudNotifyProvider({
      accessToken: env.WHATSAPP_ACCESS_TOKEN,
      phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID,
      apiVersion: env.WHATSAPP_API_VERSION,
    });
  }
  if (name === 'stub') {
    return new StubNotifyProvider();
  }
  return null;
}

export function formatNotifyAuditIp(params: {
  channel: NotifyChannel | 'unconfigured';
  event: AlertNotifyEvent;
  result: 'sent' | 'failed';
  reason?: string;
}): string {
  const parts = [`notify`, `channel=${params.channel}`, `event=${params.event}`, `result=${params.result}`];
  if (params.reason) {
    parts.push(`reason=${params.reason.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40)}`);
  }
  return parts.join(';');
}

export function parseNotifyAuditMetadata(ip: string | null): {
  channel: NotifyChannel | 'unconfigured' | null;
  event: AlertNotifyEvent | null;
} {
  if (!ip || !ip.startsWith('notify;')) {
    return { channel: null, event: null };
  }
  let channel: NotifyChannel | 'unconfigured' | null = null;
  let event: AlertNotifyEvent | null = null;
  for (const segment of ip.split(';')) {
    if (segment.startsWith('channel=')) {
      const val = segment.slice('channel='.length);
      if (val === 'telegram' || val === 'whatsapp_cloud' || val === 'stub' || val === 'unconfigured') {
        channel = val;
      }
    } else if (segment.startsWith('event=')) {
      const val = segment.slice('event='.length);
      if (val === 'created' || val === 'escalated') {
        event = val;
      }
    }
  }
  return { channel, event };
}

export function formatChannelLabel(channel: string | null | undefined): string {
  if (channel === 'telegram') return 'Telegram';
  if (channel === 'whatsapp_cloud') return 'WhatsApp';
  if (channel === 'stub') return 'Stub';
  return 'External';
}

async function safeInsertNotifyAudit(
  admin: AdminClient,
  alertId: string,
  action: 'alert.notify.sent' | 'alert.notify.failed',
  ip: string
): Promise<void> {
  try {
    await admin.schema('ops').from('audit_log').insert({
      actor_id: null,
      action,
      entity: 'alert',
      entity_id: alertId,
      ip,
    });
  } catch {
    // Audit insert failure must not throw into clinical alert path
  }
}

export interface DeliverAlertResult {
  delivered: boolean;
  skipped?: boolean;
  retryable: boolean;
  channel: NotifyChannel | 'unconfigured';
  sentCount: number;
  error?: string;
}

export async function deliverAlertNotification(params: {
  admin: AdminClient;
  alertId: string;
  event?: AlertNotifyEvent;
  env?: Record<string, string | undefined>;
  providerOverride?: NotifyProvider | null;
}): Promise<DeliverAlertResult> {
  const { admin, alertId, event = 'created', env = process.env } = params;
  const provider =
    params.providerOverride !== undefined ? params.providerOverride : getNotifyProvider(env);
  const channel: NotifyChannel | 'unconfigured' = provider?.channel ?? 'unconfigured';

  const { data: alert } = await admin
    .schema('clinical')
    .from('alerts')
    .select('id, patient_id, severity, reason, source_id, status, created_at, escalated_at')
    .eq('id', alertId)
    .is('deleted_at', null)
    .maybeSingle();

  if (!alert) {
    return { delivered: false, skipped: true, retryable: false, channel, sentCount: 0 };
  }

  if (alert.severity !== 'urgent') {
    return { delivered: false, skipped: true, retryable: false, channel, sentCount: 0 };
  }

  if (event === 'created' && alert.status === 'resolved') {
    return { delivered: false, skipped: true, retryable: false, channel, sentCount: 0 };
  }

  // Idempotent per (alert_id, event): do not resend if already delivered for this event
  const { data: existingLogs } = await admin
    .schema('ops')
    .from('audit_log')
    .select('action, ip')
    .eq('entity', 'alert')
    .eq('entity_id', alertId)
    .eq('action', 'alert.notify.sent');

  const alreadySentForEvent = (existingLogs ?? []).some((row) => {
    const meta = parseNotifyAuditMetadata(row.ip);
    return meta.event === event;
  });

  if (alreadySentForEvent) {
    return { delivered: true, skipped: true, retryable: false, channel, sentCount: 0 };
  }

  if (!provider) {
    await safeInsertNotifyAudit(
      admin,
      alertId,
      'alert.notify.failed',
      formatNotifyAuditIp({
        channel: 'unconfigured',
        event,
        result: 'failed',
        reason: 'provider_unset',
      })
    );
    return {
      delivered: false,
      retryable: false,
      channel: 'unconfigured',
      sentCount: 0,
      error: 'NOTIFY_PROVIDER not configured',
    };
  }

  const { data: patient } = await admin
    .schema('core')
    .from('patients')
    .select('id, village_id')
    .eq('id', alert.patient_id)
    .maybeSingle();

  if (!patient) {
    return { delivered: false, skipped: true, retryable: false, channel, sentCount: 0 };
  }

  const demoMap = parseDemoNotifyRecipients(env.DEMO_NOTIFY_RECIPIENTS);
  const candidates = await resolveAlertRecipients(admin, patient.id, patient.village_id, demoMap);
  const recipients = filterDeliverableRecipients(candidates);

  if (recipients.length === 0) {
    await safeInsertNotifyAudit(
      admin,
      alertId,
      'alert.notify.failed',
      formatNotifyAuditIp({
        channel,
        event,
        result: 'failed',
        reason: 'no_recipients',
      })
    );
    return {
      delivered: false,
      retryable: false,
      channel,
      sentCount: 0,
      error: 'No deliverable recipients configured',
    };
  }

  const [villageRes, vitalRes] = await Promise.all([
    admin
      .schema('core')
      .from('villages')
      .select('name')
      .eq('id', patient.village_id)
      .maybeSingle(),
    alert.source_id
      ? admin
          .schema('clinical')
          .from('vitals')
          .select('type, systolic, diastolic, value, unit')
          .eq('id', alert.source_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const villageName = villageRes.data?.name ?? 'Village';
  const readingWithUnit = deriveReadingWithUnit(vitalRes.data ?? null, alert.reason);

  const createdMs = Date.parse(alert.created_at);
  const escalatedMs = alert.escalated_at ? Date.parse(alert.escalated_at) : Date.now();
  const escalatedAfterMinutes =
    !Number.isNaN(createdMs) && !Number.isNaN(escalatedMs)
      ? Math.max(1, Math.round((escalatedMs - createdMs) / 60000))
      : getAlertEscalationMinutes(env);
  const occurredAt =
    event === 'escalated' ? (alert.escalated_at ?? new Date().toISOString()) : alert.created_at;

  let sentCount = 0;
  let lastError: string | undefined;

  for (const recipient of recipients) {
    const text = formatAlertNotificationText({
      event,
      alertId: alert.id,
      patientId: alert.patient_id,
      villageName,
      readingWithUnit,
      occurredAt,
      escalatedAfterMinutes,
      recipientRole: recipient.role,
      appUrl: env.APP_URL,
    });

    const sendRes = await provider.send({
      alertId: alert.id,
      event,
      text,
      recipient,
    });

    if (sendRes.ok) {
      sentCount += 1;
    } else {
      lastError = sendRes.error ?? 'Delivery failed';
    }
  }

  if (sentCount > 0) {
    await safeInsertNotifyAudit(
      admin,
      alertId,
      'alert.notify.sent',
      formatNotifyAuditIp({
        channel,
        event,
        result: 'sent',
      })
    );
    return {
      delivered: true,
      retryable: false,
      channel,
      sentCount,
    };
  }

  await safeInsertNotifyAudit(
    admin,
    alertId,
    'alert.notify.failed',
    formatNotifyAuditIp({
      channel,
      event,
      result: 'failed',
      reason: 'provider_error',
    })
  );
  return {
    delivered: false,
    retryable: true,
    channel,
    sentCount: 0,
    error: lastError ?? 'Notification provider failed',
  };
}
