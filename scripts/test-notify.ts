import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();

import {
  formatAlertNotificationText,
  getNotifyProvider,
  getNotifyProviderName,
  parseDemoNotifyRecipients,
  type NotifyRecipientRole,
} from '../src/lib/notify';

async function main() {
  const providerName = getNotifyProviderName(process.env);
  const provider = getNotifyProvider(process.env);

  if (providerName === 'unconfigured' || !provider) {
    console.error(
      'NOTIFY_PROVIDER is not configured. Set NOTIFY_PROVIDER (telegram | whatsapp_cloud | stub), provider credentials (e.g. TELEGRAM_BOT_TOKEN), and DEMO_NOTIFY_RECIPIENTS in .env.local.'
    );
    process.exit(1);
  }

  const demoMap = parseDemoNotifyRecipients(process.env.DEMO_NOTIFY_RECIPIENTS);
  let role: NotifyRecipientRole = 'doctor';
  let targetId = demoMap.doctor ?? demoMap.health_worker ?? '';

  if (!demoMap.doctor && demoMap.health_worker) {
    role = 'health_worker';
  }
  if (!targetId) {
    const firstNonRole = Object.entries(demoMap).find(
      ([, v]) => v && !v.includes('your-telegram-chat-id')
    );
    if (firstNonRole) {
      targetId = firstNonRole[1];
    }
  }
  if (targetId.includes('your-telegram-chat-id')) {
    targetId = '';
  }

  if (!targetId && providerName === 'stub') {
    targetId = 'stub-target';
  }

  if (!targetId) {
    console.error(
      'No recipient target found in DEMO_NOTIFY_RECIPIENTS (expected JSON keyed by user id or role, e.g. doctor / health_worker).'
    );
    process.exit(1);
  }

  const demoAlertId = '00000000-0000-4000-8000-000000000001';
  const demoPatientId = 'demo0001-0000-4000-8000-000000000001';
  const text = formatAlertNotificationText({
    event: 'created',
    alertId: demoAlertId,
    patientId: demoPatientId,
    villageName: 'Sector 1 — Kishanpur',
    readingWithUnit: 'BP 188/122 mmHg',
    occurredAt: new Date(),
    recipientRole: role,
    appUrl: process.env.APP_URL,
  });

  const result = await provider.send({
    alertId: demoAlertId,
    event: 'created',
    text,
    recipient: {
      userId: 'demo-notify-test',
      role,
      targetId,
    },
  });

  console.info('notify:test result:', {
    ok: result.ok,
    channel: result.channel,
    externalId: result.externalId ?? null,
    sentAt: result.sentAt,
    error: result.error ?? null,
  });

  if (!result.ok) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('notify:test failed:', err instanceof Error ? err.message : 'Unknown error');
  process.exit(1);
});
