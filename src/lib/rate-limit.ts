import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';

export type RateLimitBucket = 'login' | 'register' | 'otp' | 'upload' | 'qr_resolve' | 'ai' | 'admin';

const BUCKET_LIMITS: Record<RateLimitBucket, { max: number; windowSeconds: number }> = {
  login: { max: 10, windowSeconds: 60 },
  register: { max: 5, windowSeconds: 60 },
  otp: { max: 5, windowSeconds: 60 },
  upload: { max: 20, windowSeconds: 60 },
  qr_resolve: { max: 30, windowSeconds: 60 },
  ai: { max: 15, windowSeconds: 60 },
  admin: { max: 60, windowSeconds: 60 },
};

let cachedRedis: Redis | null | undefined;
const limiters = new Map<RateLimitBucket, Ratelimit>();
const memoryWindows = new Map<string, { count: number; resetAt: number }>();

function getRedisClient(): Redis | null {
  if (cachedRedis !== undefined) {
    return cachedRedis;
  }

  if (process.env.VITEST) {
    cachedRedis = null;
    return null;
  }

  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token || url.includes('your-redis.upstash.io')) {
    cachedRedis = null;
    return null;
  }

  cachedRedis = new Redis({ url, token });
  return cachedRedis;
}

function getLimiter(bucket: RateLimitBucket): Ratelimit | null {
  const redis = getRedisClient();
  if (!redis) {
    return null;
  }

  const existing = limiters.get(bucket);
  if (existing) {
    return existing;
  }

  const cfg = BUCKET_LIMITS[bucket];
  const limiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(cfg.max, `${cfg.windowSeconds} s`),
    prefix: `sehatsetu:rl:${bucket}`,
  });
  limiters.set(bucket, limiter);
  return limiter;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: number;
}

/**
 * Enforces sliding-window rate limits via Upstash Redis.
 * Falls back to process-local memory only when Upstash is not configured in dev/test.
 */
export async function checkRateLimit(
  bucket: RateLimitBucket,
  identifier: string
): Promise<RateLimitResult> {
  const cfg = BUCKET_LIMITS[bucket];
  const limiter = getLimiter(bucket);

  if (limiter) {
    const result = await limiter.limit(identifier);
    return {
      allowed: result.success,
      limit: result.limit,
      remaining: result.remaining,
      resetAt: result.reset,
    };
  }

  const now = Date.now();
  const key = `${bucket}:${identifier}`;
  const current = memoryWindows.get(key);

  if (!current || current.resetAt <= now) {
    const resetAt = now + cfg.windowSeconds * 1000;
    memoryWindows.set(key, { count: 1, resetAt });
    return {
      allowed: true,
      limit: cfg.max,
      remaining: cfg.max - 1,
      resetAt,
    };
  }

  if (current.count >= cfg.max) {
    return {
      allowed: false,
      limit: cfg.max,
      remaining: 0,
      resetAt: current.resetAt,
    };
  }

  current.count += 1;
  return {
    allowed: true,
    limit: cfg.max,
    remaining: Math.max(0, cfg.max - current.count),
    resetAt: current.resetAt,
  };
}
