import { NextResponse } from 'next/server';
import { Redis } from '@upstash/redis';
import { checkRateLimit, isUpstashConfigured, rateLimitErrorResponse } from '@/lib/rate-limit';
import { createRequestId, extractClientIp } from '@/lib/security';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

export async function GET(request: Request) {
  const requestId = createRequestId();
  const rl = await checkRateLimit('public', extractClientIp(request));
  if (!rl.allowed) {
    return rateLimitErrorResponse(rl, requestId);
  }

  let dbStatus: 'ok' | 'error' = 'error';
  let redisStatus: 'ok' | 'unconfigured' | 'error' = isUpstashConfigured() ? 'error' : 'unconfigured';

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

  if (isUpstashConfigured()) {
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
      },
      requestId,
    },
    { status: ready ? 200 : 503 }
  );
}
