import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  deliverAlertNotification,
  deriveReadingWithUnit,
  formatAlertNotificationText,
  getNotifyProvider,
  getNotifyProviderName,
  parseDemoNotifyRecipients,
  resolveAlertRecipients,
} from '@/lib/notify';
import { TelegramNotifyProvider } from '@/lib/notify/telegram';
import { WhatsAppCloudNotifyProvider } from '@/lib/notify/whatsapp';
import { getProductionEnvWarnings, validateProductionEnv } from '@/lib/env';
import type { createAdminSupabaseClient } from '@/lib/supabase/admin';

type AdminClient = ReturnType<typeof createAdminSupabaseClient>;

interface MockDbState {
  villages: Array<Record<string, unknown>>;
  patients: Array<Record<string, unknown>>;
  staff: Array<Record<string, unknown>>;
  users: Array<Record<string, unknown>>;
  appointments: Array<Record<string, unknown>>;
  doctorVisits: Array<Record<string, unknown>>;
  vitals: Array<Record<string, unknown>>;
  alerts: Array<Record<string, unknown>>;
  auditLog: Array<Record<string, unknown>>;
}

function makeMockAdmin(state: MockDbState): AdminClient {
  const getRows = (schema: string, table: string): Array<Record<string, unknown>> => {
    if (schema === 'core' && table === 'villages') return state.villages;
    if (schema === 'core' && table === 'patients') return state.patients;
    if (schema === 'core' && table === 'staff') return state.staff;
    if (schema === 'core' && table === 'users') return state.users;
    if (schema === 'clinical' && table === 'appointments') return state.appointments;
    if (schema === 'clinical' && table === 'doctor_visits') return state.doctorVisits;
    if (schema === 'clinical' && table === 'vitals') return state.vitals;
    if (schema === 'clinical' && table === 'alerts') return state.alerts;
    if (schema === 'ops' && table === 'audit_log') return state.auditLog;
    return [];
  };

  return {
    schema: (schema: string) => ({
      from: (table: string) => {
        const filters: Array<(row: Record<string, unknown>) => boolean> = [];
        const apply = () => getRows(schema, table).filter((r) => filters.every((fn) => fn(r)));

        const builder = {
          select: () => builder,
          eq: (col: string, val: unknown) => {
            filters.push((r) => r[col] === val);
            return builder;
          },
          in: (col: string, vals: unknown[]) => {
            filters.push((r) => vals.includes(r[col]));
            return builder;
          },
          is: (col: string, val: unknown) => {
            filters.push((r) => (r[col] ?? null) === val);
            return builder;
          },
          order: () => builder,
          then: (resolve: (res: { data: unknown[]; error: null }) => void) => {
            resolve({ data: apply(), error: null });
          },
          maybeSingle: async () => ({ data: apply()[0] ?? null, error: null }),
          insert: async (row: Record<string, unknown>) => {
            getRows(schema, table).push({
              id: `log-${getRows(schema, table).length + 1}`,
              at: new Date().toISOString(),
              ...row,
            });
            return { error: null };
          },
        };
        return builder;
      },
    }),
  } as unknown as AdminClient;
}

describe('Urgent alert notifications (T1)', () => {
  const VILLAGE_1 = '11111111-1111-4111-8111-111111111111';
  const VILLAGE_2 = '11111111-1111-4111-8111-222222222222';
  const PATIENT_ID = '22222222-2222-4222-8222-222222222222';
  const ALERT_ID = '88881111-1111-4111-8111-111111111111';
  const VITAL_ID = '77771111-1111-4111-8111-111111111111';

  let state: MockDbState;

  beforeEach(() => {
    state = {
      villages: [{ id: VILLAGE_1, name: 'Sector 1 — Kishanpur' }],
      patients: [
        {
          id: PATIENT_ID,
          village_id: VILLAGE_1,
          full_name: 'Fictional Patient Kavita',
          phone: '+919000000099',
        },
      ],
      staff: [
        { user_id: 'hw-village-1', village_ids: [VILLAGE_1], verified_at: '2026-12-01T00:00:00Z' },
        { user_id: 'hw-pending', village_ids: [VILLAGE_1], verified_at: null },
        { user_id: 'hw-village-2', village_ids: [VILLAGE_2], verified_at: '2026-12-01T00:00:00Z' },
        { user_id: 'doc-village-1', village_ids: [VILLAGE_1], verified_at: '2026-12-01T00:00:00Z' },
        { user_id: 'doc-appt', village_ids: [VILLAGE_2], verified_at: '2026-12-01T00:00:00Z' },
        { user_id: 'pharm-1', village_ids: [VILLAGE_1], verified_at: '2026-12-01T00:00:00Z' },
      ],
      users: [
        { id: 'hw-village-1', role: 'health_worker', status: 'active' },
        { id: 'hw-pending', role: 'health_worker', status: 'active' },
        { id: 'hw-village-2', role: 'health_worker', status: 'active' },
        { id: 'doc-village-1', role: 'doctor', status: 'active' },
        { id: 'doc-appt', role: 'doctor', status: 'active' },
        { id: 'pharm-1', role: 'pharmacist', status: 'active' },
      ],
      appointments: [{ patient_id: PATIENT_ID, doctor_id: 'doc-appt', status: 'booked', deleted_at: null }],
      doctorVisits: [],
      vitals: [{ id: VITAL_ID, type: 'bp', systolic: 188, diastolic: 122, value: null, unit: 'mmHg' }],
      alerts: [
        {
          id: ALERT_ID,
          patient_id: PATIENT_ID,
          severity: 'urgent',
          reason: 'Urgent blood pressure reading: 188/122 mmHg',
          source_id: VITAL_ID,
          status: 'open',
          created_at: '2026-12-17T08:52:00.000Z', // 14:22 IST
          escalated_at: '2026-12-17T09:07:00.000Z', // 14:37 IST (15 min later)
          deleted_at: null,
        },
      ],
      auditLog: [],
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('formats urgent and escalated messages without patient name, phone, or diagnosis', () => {
    const reading = deriveReadingWithUnit(
      { type: 'bp', systolic: 188, diastolic: 122, value: null, unit: 'mmHg' },
      null
    );
    const createdText = formatAlertNotificationText({
      event: 'created',
      alertId: ALERT_ID,
      patientId: PATIENT_ID,
      villageName: 'Sector 1 — Kishanpur',
      readingWithUnit: reading,
      occurredAt: '2026-12-17T08:52:00.000Z',
      recipientRole: 'doctor',
      appUrl: 'https://sehatsafe.example',
    });

    expect(createdText).toBe(
      `URGENT · Patient PT-22222222 · Sector 1 — Kishanpur · BP 188/122 mmHg · 14:22 IST · https://sehatsafe.example/doctor/alerts?alert=${ALERT_ID}`
    );
    expect(createdText).not.toContain('Fictional Patient Kavita');
    expect(createdText).not.toContain('9000000099');
    expect(createdText.toLowerCase()).not.toContain('hypertension');

    const escalatedText = formatAlertNotificationText({
      event: 'escalated',
      alertId: ALERT_ID,
      patientId: PATIENT_ID,
      villageName: 'Sector 1 — Kishanpur',
      readingWithUnit: reading,
      occurredAt: '2026-12-17T09:07:00.000Z',
      escalatedAfterMinutes: 15,
      recipientRole: 'health_worker',
      appUrl: 'https://sehatsafe.example',
    });

    expect(escalatedText).toContain('ESCALATED: not acknowledged after 15 min');
    expect(escalatedText).toContain(`/health-worker/alerts?alert=${ALERT_ID}`);
  });

  it('selects verified village health workers and village/patient doctors with DEMO_NOTIFY_RECIPIENTS mapping', async () => {
    const admin = makeMockAdmin(state);
    const demoMap = parseDemoNotifyRecipients(
      JSON.stringify({
        'doc-appt': 'chat-doc-specific',
        doctor: 'chat-doc-role',
        health_worker: 'chat-hw-role',
      })
    );

    const recipients = await resolveAlertRecipients(admin, PATIENT_ID, VILLAGE_1, demoMap);
    const ids = recipients.map((r) => r.userId);

    expect(ids).toContain('hw-village-1');
    expect(ids).toContain('doc-village-1');
    expect(ids).toContain('doc-appt');
    expect(ids).not.toContain('hw-pending');
    expect(ids).not.toContain('hw-village-2');
    expect(ids).not.toContain('pharm-1');

    expect(recipients.find((r) => r.userId === 'doc-appt')?.targetId).toBe('chat-doc-specific');
    expect(recipients.find((r) => r.userId === 'doc-village-1')?.targetId).toBe('chat-doc-role');
    expect(recipients.find((r) => r.userId === 'hw-village-1')?.targetId).toBe('chat-hw-role');
  });

  it('uses stub provider by default in tests and logs redacted line without tokens or chat ids', async () => {
    const origProvider = process.env.NOTIFY_PROVIDER;
    delete process.env.NOTIFY_PROVIDER;
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => undefined);

    try {
      expect(getNotifyProviderName()).toBe('stub');
      const provider = getNotifyProvider();
      expect(provider?.channel).toBe('stub');

      const admin = makeMockAdmin(state);
      const res = await deliverAlertNotification({
        admin,
        alertId: ALERT_ID,
        event: 'created',
        env: {
          ...process.env,
          DEMO_NOTIFY_RECIPIENTS: JSON.stringify({
            doctor: '99887766',
            health_worker: '55443322',
          }),
          APP_URL: 'https://sehatsafe.example',
        },
      });

      expect(res.delivered).toBe(true);
      expect(res.channel).toBe('stub');
      expect(res.sentCount).toBe(2);
      const loggedText = infoSpy.mock.calls.map((c) => c.join(' ')).join('\n');
      expect(loggedText).toContain('NOTIFY_STUB_SENT');
      expect(loggedText).not.toContain('99887766');
      expect(loggedText).not.toContain('55443322');
      expect(loggedText).not.toContain('Fictional Patient Kavita');
    } finally {
      if (origProvider !== undefined) process.env.NOTIFY_PROVIDER = origProvider;
      else delete process.env.NOTIFY_PROVIDER;
    }
  });

  it('sends via Telegram Bot API fetch without leaking token and enforces idempotency per (alertId, event)', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ ok: true, result: { message_id: 42 } }), { status: 200 })
    );
    vi.stubGlobal('fetch', fetchMock);

    const admin = makeMockAdmin(state);
    const env = {
      NOTIFY_PROVIDER: 'telegram',
      TELEGRAM_BOT_TOKEN: '123456:SECRET_TEST_TOKEN',
      DEMO_NOTIFY_RECIPIENTS: JSON.stringify({ doctor: '111222', health_worker: '333444' }),
      APP_URL: 'https://sehatsafe.example',
    };

    const first = await deliverAlertNotification({
      admin,
      alertId: ALERT_ID,
      event: 'created',
      env,
    });
    expect(first.delivered).toBe(true);
    expect(first.channel).toBe('telegram');
    expect(first.sentCount).toBe(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(state.auditLog.some((l) => l.action === 'alert.notify.sent')).toBe(true);

    // Ensure no PHI or secret token in Telegram payloads or audit log
    for (const call of fetchMock.mock.calls as unknown as Array<[string, RequestInit]>) {
      const [url, init] = call;
      expect(url).toBe('https://api.telegram.org/bot123456:SECRET_TEST_TOKEN/sendMessage');
      const bodyStr = String(init.body ?? '');
      expect(bodyStr).not.toContain('Fictional Patient Kavita');
      expect(bodyStr).not.toContain('9000000099');
    }
    expect(JSON.stringify(state.auditLog)).not.toContain('SECRET_TEST_TOKEN');
    expect(JSON.stringify(state.auditLog)).not.toContain('111222');

    // Duplicate 'created' dispatch is idempotent
    const duplicate = await deliverAlertNotification({
      admin,
      alertId: ALERT_ID,
      event: 'created',
      env,
    });
    expect(duplicate.skipped).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Separate 'escalated' event sends once, then skips duplicates
    const escalated = await deliverAlertNotification({
      admin,
      alertId: ALERT_ID,
      event: 'escalated',
      env,
    });
    expect(escalated.delivered).toBe(true);
    expect(escalated.sentCount).toBe(2);
    expect(fetchMock).toHaveBeenCalledTimes(4);

    const duplicateEsc = await deliverAlertNotification({
      admin,
      alertId: ALERT_ID,
      event: 'escalated',
      env,
    });
    expect(duplicateEsc.skipped).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('isolates provider failures cleanly and returns retryable failure without throwing or leaking secrets', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('upstream error', { status: 502 }))
    );

    const admin = makeMockAdmin(state);
    const result = await deliverAlertNotification({
      admin,
      alertId: ALERT_ID,
      event: 'created',
      env: {
        NOTIFY_PROVIDER: 'telegram',
        TELEGRAM_BOT_TOKEN: 'secret-token-xyz',
        DEMO_NOTIFY_RECIPIENTS: JSON.stringify({ doctor: '111222' }),
        APP_URL: 'https://sehatsafe.example',
      },
    });

    expect(result.delivered).toBe(false);
    expect(result.retryable).toBe(true);
    expect(result.error).toBe('Telegram API HTTP 502');
    expect(result.error).not.toContain('secret-token-xyz');
    expect(state.auditLog.some((l) => l.action === 'alert.notify.failed')).toBe(true);

    // Also verify Telegram & WhatsApp direct provider abort/network failure isolation
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('network down for secret-token-xyz');
    }));
    const tg = new TelegramNotifyProvider('secret-token-xyz');
    const tgRes = await tg.send({
      alertId: ALERT_ID,
      event: 'created',
      text: 'test',
      recipient: { userId: 'u1', role: 'doctor', targetId: '111222' },
    });
    expect(tgRes.ok).toBe(false);
    expect(tgRes.error).not.toContain('secret-token-xyz');

    const wa = new WhatsAppCloudNotifyProvider({
      accessToken: 'wa-secret',
      phoneNumberId: '100200300',
    });
    const waRes = await wa.send({
      alertId: ALERT_ID,
      event: 'created',
      text: 'test',
      recipient: { userId: 'u1', role: 'doctor', targetId: '+919000000000' },
    });
    expect(waRes.ok).toBe(false);
    expect(waRes.error).not.toContain('wa-secret');
  });

  it('warns in production when NOTIFY_PROVIDER is unset without crashing validateProductionEnv', () => {
    const baseEnv = {
      NEXT_PUBLIC_SUPABASE_URL: 'https://demo.supabase.co',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon-real-key',
      SUPABASE_SERVICE_ROLE_KEY: 'service-real-key',
      UPSTASH_REDIS_REST_URL: 'https://real-redis.upstash.io',
      UPSTASH_REDIS_REST_TOKEN: 'real-redis-token',
      CRON_SECRET: '12345678901234567890123456789012',
      APP_URL: 'https://sehatsafe.example.com',
    };

    expect(validateProductionEnv(baseEnv)).toEqual({ ok: true });
    expect(getProductionEnvWarnings(baseEnv)).toHaveLength(1);

    const badTelegram = validateProductionEnv({
      ...baseEnv,
      NOTIFY_PROVIDER: 'telegram',
    });
    expect(badTelegram.ok).toBe(false);
    if (!badTelegram.ok) {
      expect(badTelegram.missingOrInvalid).toContain(
        'TELEGRAM_BOT_TOKEN (required when NOTIFY_PROVIDER=telegram)'
      );
    }

    const goodTelegram = validateProductionEnv({
      ...baseEnv,
      NOTIFY_PROVIDER: 'telegram',
      TELEGRAM_BOT_TOKEN: '123456:real-token',
    });
    expect(goodTelegram).toEqual({ ok: true });
    expect(getProductionEnvWarnings({ ...baseEnv, NOTIFY_PROVIDER: 'telegram' })).toHaveLength(0);
  });
});
