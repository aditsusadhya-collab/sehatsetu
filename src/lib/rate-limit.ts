import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';
import { BRAND } from '@/lib/brand';
import { apiError } from '@/lib/security';

export type RateLimitBucket =
  | 'login'
  | 'register'
  | 'otp'
  | 'upload'
  | 'qr_resolve'
  | 'ai'
  | 'admin'
  | 'public'
  | 'cron';

const FAIL_CLOSED_IN_PROD_BUCKETS: ReadonlySet<RateLimitBucket> = new Set([
  'login',
  'register',
  'otp',
  'upload',
  'qr_resolve',
  'ai',
]);

const BUCKET_LIMITS: Record<RateLimitBucket, { max: number; windowSeconds: number }> = {
  login: { max: 10, windowSeconds: 60 },
  register: { max: 5, windowSeconds: 60 },
  otp: { max: 5, windowSeconds: 60 },
  upload: { max: 20, windowSeconds: 60 },
  qr_resolve: { max: 30, windowSeconds: 60 },
  ai: { max: 15, windowSeconds: 60 },
  admin: { max: 60, windowSeconds: 60 },
  public: { max: 60, windowSeconds: 60 },
  cron: { max: 30, windowSeconds: 60 },
};

let cachedRedis: Redis | null | undefined;
let loggedProdWarning = false;
const limiters = new Map<RateLimitBucket, Ratelimit>();
const memoryWindows = new Map<string, { count: number; resetAt: number }>();

export function isUpstashConfigured(): boolean {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  return Boolean(
    url &&
      token &&
      !url.includes('your-redis.upstash.io') &&
      !token.includes('your-upstash-redis-token')
  );
}

function getRedisClient(): Redis | null {
  if (cachedRedis !== undefined) {
    return cachedRedis;
  }

  if (process.env.VITEST) {
    cachedRedis = null;
    return null;
  }

  if (!isUpstashConfigured()) {
    if (process.env.NODE_ENV === 'production' && !loggedProdWarning) {
      loggedProdWarning = true;
      console.error(
        JSON.stringify({
          ts: new Date().toISOString(),
          level: 'error',
          code: 'RATE_LIMIT_UPSTASH_MISSING',
          message:
            'Upstash Redis is not configured in production; failing closed on auth/upload/QR/AI routes.',
        })
      );
    }
    cachedRedis = null;
    return null;
  }

  cachedRedis = new Redis({
    url: process.env.UPSTASH_REDIS_REST_URL!,
    token: process.env.UPSTASH_REDIS_REST_TOKEN!,
  });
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
    prefix: `${BRAND.rateLimitPrefix}:${bucket}`,
  });
  limiters.set(bucket, limiter);
  return limiter;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: number;
  unavailable?: boolean;
}

/**
 * Enforces sliding-window rate limits via Upstash Redis.
 * In production, fails closed on sensitive buckets (login, register, otp, upload, qr_resolve, ai)
 * if Upstash Redis is missing or unreachable. Falls back to in-memory sliding window only in dev/test
 * or non-sensitive buckets.
 */
export async function checkRateLimit(
  bucket: RateLimitBucket,
  identifier: string
): Promise<RateLimitResult> {
  const cfg = BUCKET_LIMITS[bucket];
  const isProdFailClosed =
    process.env.NODE_ENV === 'production' &&
    !process.env.VITEST &&
    FAIL_CLOSED_IN_PROD_BUCKETS.has(bucket);

  const limiter = getLimiter(bucket);

  if (limiter) {
    try {
      const result = await limiter.limit(identifier);
      return {
        allowed: result.success,
        limit: result.limit,
        remaining: result.remaining,
        resetAt: result.reset,
      };
    } catch {
      if (isProdFailClosed) {
        return {
          allowed: false,
          limit: cfg.max,
          remaining: 0,
          resetAt: Date.now() + cfg.windowSeconds * 1000,
          unavailable: true,
        };
      }
    }
  } else if (isProdFailClosed) {
    return {
      allowed: false,
      limit: cfg.max,
      remaining: 0,
      resetAt: Date.now() + cfg.windowSeconds * 1000,
      unavailable: true,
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

export function resetRateLimitMemoryForTests(): void {
  memoryWindows.clear();
  limiters.clear();
  cachedRedis = undefined;
  loggedProdWarning = false;
}

export function rateLimitErrorResponse(rl: RateLimitResult, requestId: string, message = 'Too many requests') {
  if (rl.unavailable) {
    return apiError(
      'RATE_LIMIT_UNAVAILABLE',
      'Rate limiter service is unavailable in production',
      503,
      requestId
    );
  }
  return apiError('RATE_LIMITED', message, 429, requestId);
}
