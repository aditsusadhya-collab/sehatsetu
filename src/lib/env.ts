import { z } from 'zod';

const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1),
});

const serverEnvSchema = publicEnvSchema.extend({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  UPSTASH_REDIS_REST_URL: z.string().url().optional(),
  UPSTASH_REDIS_REST_TOKEN: z.string().min(1).optional(),
  LLM_PROVIDER: z.string().min(1).optional(),
  LLM_MODEL: z.string().min(1).optional(),
  LLM_API_KEY: z.string().min(1).optional(),
  CRON_SECRET: z.string().min(1).optional(),
  APP_URL: z.string().url().default('http://localhost:3000'),
});

const PLACEHOLDER_TOKENS = [
  'your-project-ref.supabase.co',
  'your-supabase-anon-key',
  'your-supabase-service-role-key',
  'your-redis.upstash.io',
  'your-upstash-redis-token',
  'your-llm-api-key',
  'replace-with-32-char-random-secret',
];

function isPlaceholderValue(value: string | undefined): boolean {
  if (!value) return true;
  return PLACEHOLDER_TOKENS.some((token) => value.includes(token));
}

export function getPublicEnv() {
  return publicEnvSchema.parse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });
}

export function getServerEnv() {
  if (typeof window !== 'undefined') {
    throw new Error('getServerEnv() must never be called in the browser');
  }
  return serverEnvSchema.parse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL || undefined,
    UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN || undefined,
    LLM_PROVIDER: process.env.LLM_PROVIDER || undefined,
    LLM_MODEL: process.env.LLM_MODEL || undefined,
    LLM_API_KEY: process.env.LLM_API_KEY || undefined,
    CRON_SECRET: process.env.CRON_SECRET || undefined,
    APP_URL: process.env.APP_URL || 'http://localhost:3000',
  });
}

/**
 * Validates required production environment variables at server startup.
 * Fails fast if any critical credential is missing, malformed, or left as a template placeholder.
 */
export function validateProductionEnv(
  env: Record<string, string | undefined> = process.env
): { ok: true } | { ok: false; missingOrInvalid: string[] } {
  const issues: string[] = [];

  const requiredNonPlaceholder = [
    'NEXT_PUBLIC_SUPABASE_URL',
    'NEXT_PUBLIC_SUPABASE_ANON_KEY',
    'SUPABASE_SERVICE_ROLE_KEY',
    'UPSTASH_REDIS_REST_URL',
    'UPSTASH_REDIS_REST_TOKEN',
    'APP_URL',
  ];

  for (const key of requiredNonPlaceholder) {
    const val = env[key];
    if (!val || isPlaceholderValue(val)) {
      issues.push(key);
    }
  }

  const cronSecret = env.CRON_SECRET;
  if (!cronSecret || isPlaceholderValue(cronSecret) || cronSecret.length < 32) {
    issues.push('CRON_SECRET (must be >= 32 characters)');
  }

  if (env.LLM_PROVIDER && isPlaceholderValue(env.LLM_API_KEY)) {
    issues.push('LLM_API_KEY (required when LLM_PROVIDER is set)');
  }

  if (issues.length > 0) {
    return { ok: false, missingOrInvalid: issues };
  }
  return { ok: true };
}
