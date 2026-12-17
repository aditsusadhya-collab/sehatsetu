import { describe, it, expect, vi, beforeEach } from 'vitest';
import { validateProductionEnv } from '@/lib/env';
import { getTodayIstIso } from '@/lib/date';
import {
  DEFAULT_ALERT_ESCALATION_MINUTES,
  getAlertEscalationMinutes,
  parseAlertEscalationMinutes,
} from '@/lib/clinical/alerts';
import { GET as cronGet, POST as cronPost } from '@/app/api/v1/jobs/process/route';

vi.mock('@/lib/outbox', () => ({
  processOutboxBatch: vi.fn(async () => ({
    processed: 2,
    succeeded: 2,
    retried: 0,
    deadLettered: 0,
    orphansCleaned: 0,
  })),
}));

describe('Phase 2 deployment & runtime readiness', () => {
  const validProdEnv = {
    NEXT_PUBLIC_SUPABASE_URL: 'https://demo.supabase.co',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon-real-key',
    SUPABASE_SERVICE_ROLE_KEY: 'service-real-key',
    UPSTASH_REDIS_REST_URL: 'https://real-redis.upstash.io',
    UPSTASH_REDIS_REST_TOKEN: 'real-redis-token',
    CRON_SECRET: '12345678901234567890123456789012',
    APP_URL: 'https://sehatsetu.example.com',
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects missing or placeholder production environment variables', () => {
    expect(validateProductionEnv(validProdEnv)).toEqual({ ok: true });

    const placeholderCheck = validateProductionEnv({
      ...validProdEnv,
      UPSTASH_REDIS_REST_URL: 'https://your-redis.upstash.io',
      CRON_SECRET: 'short',
      ALERT_ESCALATION_MINUTES: '90',
    });
    expect(placeholderCheck.ok).toBe(false);
    if (!placeholderCheck.ok) {
      expect(placeholderCheck.missingOrInvalid).toContain('UPSTASH_REDIS_REST_URL');
      expect(placeholderCheck.missingOrInvalid).toContain('CRON_SECRET (must be >= 32 characters)');
      expect(placeholderCheck.missingOrInvalid).toContain(
        'ALERT_ESCALATION_MINUTES (must be an integer 1-60)'
      );
    }

    expect(parseAlertEscalationMinutes(undefined)).toBe(DEFAULT_ALERT_ESCALATION_MINUTES);
    expect(parseAlertEscalationMinutes('0')).toBe(DEFAULT_ALERT_ESCALATION_MINUTES);
    expect(parseAlertEscalationMinutes('61')).toBe(DEFAULT_ALERT_ESCALATION_MINUTES);
    expect(getAlertEscalationMinutes({ ALERT_ESCALATION_MINUTES: '2' })).toBe(2);
    expect(validateProductionEnv({ ...validProdEnv, ALERT_ESCALATION_MINUTES: '2' })).toEqual({
      ok: true,
    });
  });

  it('supports both GET (Vercel Cron) and POST with timing-safe CRON_SECRET', async () => {
    const origSecret = process.env.CRON_SECRET;
    process.env.CRON_SECRET = '12345678901234567890123456789012';
    try {
      const badGet = new Request('https://sehatsetu.example.com/api/v1/jobs/process', {
        method: 'GET',
        headers: { authorization: 'Bearer wrong' },
      });
      expect((await cronGet(badGet)).status).toBe(401);

      const badPost = new Request('https://sehatsetu.example.com/api/v1/jobs/process', {
        method: 'POST',
        headers: { authorization: 'Bearer wrong' },
      });
      expect((await cronPost(badPost)).status).toBe(401);

      const goodGet = new Request('https://sehatsetu.example.com/api/v1/jobs/process', {
        method: 'GET',
        headers: { authorization: 'Bearer 12345678901234567890123456789012' },
      });
      const resGet = await cronGet(goodGet);
      expect(resGet.status).toBe(200);
      const bodyGet = await resGet.json();
      expect(bodyGet.ok).toBe(true);
      expect(bodyGet.processed).toBe(2);

      const goodPost = new Request('https://sehatsetu.example.com/api/v1/jobs/process', {
        method: 'POST',
        headers: { authorization: 'Bearer 12345678901234567890123456789012' },
      });
      const resPost = await cronPost(goodPost);
      expect(resPost.status).toBe(200);
    } finally {
      if (origSecret !== undefined) process.env.CRON_SECRET = origSecret;
      else delete process.env.CRON_SECRET;
    }
  });

  it('formats IST (Asia/Kolkata) calendar dates accurately across UTC midnight boundary', () => {
    // 2026-12-09T20:00:00Z is 2026-12-10 01:30:00 IST
    const utcNight = new Date('2026-12-09T20:00:00.000Z');
    expect(getTodayIstIso(0, utcNight)).toBe('2026-12-10');
    expect(getTodayIstIso(30, utcNight)).toBe('2027-01-09');
  });
});
