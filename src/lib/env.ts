import { z } from 'zod';
import {
  DEFAULT_ALERT_ESCALATION_MINUTES,
  MAX_ALERT_ESCALATION_MINUTES,
  MIN_ALERT_ESCALATION_MINUTES,
} from '@/lib/clinical/alerts';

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
  ALERT_ESCALATION_MINUTES: z.coerce
    .number()
    .int()
    .min(MIN_ALERT_ESCALATION_MINUTES)
    .max(MAX_ALERT_ESCALATION_MINUTES)
    .default(DEFAULT_ALERT_ESCALATION_MINUTES),
  NOTIFY_PROVIDER: z.enum(['telegram', 'whatsapp_cloud', 'stub']).optional(),
  TELEGRAM_BOT_TOKEN: z.string().min(1).optional(),
  WHATSAPP_ACCESS_TOKEN: z.string().min(1).optional(),
  WHATSAPP_PHONE_NUMBER_ID: z.string().min(1).optional(),
  DEMO_NOTIFY_RECIPIENTS: z.string().min(1).optional(),
});

const PLACEHOLDER_TOKENS = [
  'your-project-ref.supabase.co',
  'your-supabase-anon-key',
  'your-supabase-service-role-key',
  'your-redis.upstash.io',
  'your-upstash-redis-token',
  'your-llm-api-key',
  'replace-with-32-char-random-secret',
  'your-telegram-bot-token',
  'your-telegram-chat-id',
  'your-whatsapp-access-token',
  'your-whatsapp-phone-number-id',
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
    ALERT_ESCALATION_MINUTES: process.env.ALERT_ESCALATION_MINUTES || undefined,
    NOTIFY_PROVIDER: process.env.NOTIFY_PROVIDER || undefined,
    TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN || undefined,
    WHATSAPP_ACCESS_TOKEN: process.env.WHATSAPP_ACCESS_TOKEN || undefined,
    WHATSAPP_PHONE_NUMBER_ID: process.env.WHATSAPP_PHONE_NUMBER_ID || undefined,
    DEMO_NOTIFY_RECIPIENTS: process.env.DEMO_NOTIFY_RECIPIENTS || undefined,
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

  if (env.ALERT_ESCALATION_MINUTES !== undefined && env.ALERT_ESCALATION_MINUTES !== '') {
    const minutes = Number(env.ALERT_ESCALATION_MINUTES.trim());
    if (
      !Number.isInteger(minutes) ||
      minutes < MIN_ALERT_ESCALATION_MINUTES ||
      minutes > MAX_ALERT_ESCALATION_MINUTES
    ) {
      issues.push(
        `ALERT_ESCALATION_MINUTES (must be an integer ${MIN_ALERT_ESCALATION_MINUTES}-${MAX_ALERT_ESCALATION_MINUTES})`
      );
    }
  }

  const notifyProvider = env.NOTIFY_PROVIDER?.trim().toLowerCase();
  if (notifyProvider) {
    if (!['telegram', 'whatsapp_cloud', 'stub'].includes(notifyProvider)) {
      issues.push('NOTIFY_PROVIDER (must be telegram, whatsapp_cloud, or stub)');
    } else if (notifyProvider === 'telegram' && isPlaceholderValue(env.TELEGRAM_BOT_TOKEN)) {
      issues.push('TELEGRAM_BOT_TOKEN (required when NOTIFY_PROVIDER=telegram)');
    } else if (
      notifyProvider === 'whatsapp_cloud' &&
      (isPlaceholderValue(env.WHATSAPP_ACCESS_TOKEN) ||
        isPlaceholderValue(env.WHATSAPP_PHONE_NUMBER_ID))
    ) {
      issues.push(
        'WHATSAPP_ACCESS_TOKEN / WHATSAPP_PHONE_NUMBER_ID (required when NOTIFY_PROVIDER=whatsapp_cloud)'
      );
    }
  }

  if (issues.length > 0) {
    return { ok: false, missingOrInvalid: issues };
  }
  return { ok: true };
}

/**
 * Returns non-fatal production environment warnings to log at startup without crashing.
 */
export function getProductionEnvWarnings(
  env: Record<string, string | undefined> = process.env
): string[] {
  const warnings: string[] = [];
  if (!env.NOTIFY_PROVIDER || !env.NOTIFY_PROVIDER.trim()) {
    warnings.push('NOTIFY_PROVIDER is unset; external urgent alert notifications are disabled.');
  }
  return warnings;
}
