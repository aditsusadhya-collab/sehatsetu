import { NextResponse } from 'next/server';
import { Redis } from '@upstash/redis';
import { getNotifyProviderName } from '@/lib/notify';
import { checkRateLimit, isUpstashConfigured, rateLimitErrorResponse } from '@/lib/rate-limit';
import { createRequestId, extractClientIp } from '@/lib/security';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

function isNotificationChannelConfigured(
  provider: ReturnType<typeof getNotifyProviderName>,
  env: Record<string, string | undefined> = process.env
): boolean {
  if (provider === 'telegram') {
    return Boolean(env.TELEGRAM_BOT_TOKEN && !env.TELEGRAM_BOT_TOKEN.includes('your-telegram-bot-token'));
  }
  if (provider === 'whatsapp_cloud') {
    return Boolean(
      env.WHATSAPP_ACCESS_TOKEN &&
        env.WHATSAPP_PHONE_NUMBER_ID &&
        !env.WHATSAPP_ACCESS_TOKEN.includes('your-whatsapp-access-token')
    );
  }
  if (provider === 'stub') return true;
  return false;
}

export async function GET(request: Request) {
  const requestId = createRequestId();
  const rl = await checkRateLimit('public', extractClientIp(request));
  if (!rl.allowed) {
    return rateLimitErrorResponse(rl, requestId);
  }

  const upstashConfigured = isUpstashConfigured();
  const notifyProvider = getNotifyProviderName();
  const notifyConfigured = isNotificationChannelConfigured(notifyProvider);

  let dbStatus: 'ok' | 'error' = 'error';
  let redisStatus: 'ok' | 'unconfigured' | 'error' = upstashConfigured ? 'error' : 'unconfigured';

  try {
    const admin = createAdminSupabaseClient();
    const { error } = await admin
      .schema('core')
      .from('villages')
      .select('id', { count: 'exact', head: true })
      .limit(1);
    if (!error) {
      dbStatus = 'ok';
    }
  } catch {
    dbStatus = 'error';
  }

  if (upstashConfigured) {
    try {
      const redis = new Redis({
        url: process.env.UPSTASH_REDIS_REST_URL!,
        token: process.env.UPSTASH_REDIS_REST_TOKEN!,
      });
      await redis.ping();
      redisStatus = 'ok';
    } catch {
      redisStatus = 'error';
    }
  }

  const ready = dbStatus === 'ok' && redisStatus !== 'error';
  return NextResponse.json(
    {
      status: ready ? 'ready' : 'not_ready',
      checks: {
        db: dbStatus,
        redis: redisStatus,
        rateLimit: {
          configured: upstashConfigured,
          mode: upstashConfigured
            ? 'upstash'
            : process.env.NODE_ENV === 'production'
            ? 'fail_closed_503'
            : 'memory_dev',
        },
        notifications: {
          configured: notifyConfigured,
          provider: notifyProvider,
        },
      },
      requestId,
    },
    { status: ready ? 200 : 503 }
  );
}
