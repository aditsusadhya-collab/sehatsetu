import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import type { ApiError } from '@/lib/contracts';

export function createRequestId(): string {
  return crypto.randomUUID();
}

export function extractClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = request.headers.get('x-real-ip');
  return realIp ? realIp.trim().slice(0, 64) : 'unknown';
}

export function apiError(
  code: string,
  message: string,
  status: number,
  requestId: string
): NextResponse<ApiError> {
  return NextResponse.json(
    {
      code,
      message,
      requestId,
    },
    { status }
  );
}

/**
 * Verifies same-origin for cookie-authenticated state-changing requests (CSRF defense).
 * Non-browser API callers using Bearer tokens without cookies are also allowed when Origin is absent,
 * whereas browser cookie requests must present a matching Origin or Referer.
 */
export function verifySameOrigin(request: Request): boolean {
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }

  const origin = request.headers.get('origin');
  const referer = request.headers.get('referer');
  const hasCookies = Boolean(request.headers.get('cookie'));

  if (!origin && !referer) {
    return !hasCookies;
  }

  const allowedOrigins = new Set<string>();
  const appUrl = process.env.APP_URL;
  if (appUrl) {
    try {
      allowedOrigins.add(new URL(appUrl).origin);
    } catch {
      // Ignore malformed APP_URL
    }
  }

  const host = request.headers.get('host');
  const proto = request.headers.get('x-forwarded-proto') ?? 'http';
  if (host) {
    allowedOrigins.add(`${proto}://${host}`);
    allowedOrigins.add(`https://${host}`);
    allowedOrigins.add(`http://${host}`);
  }

  const candidate = origin ?? referer;
  if (!candidate) {
    return false;
  }

  try {
    return allowedOrigins.has(new URL(candidate).origin);
  } catch {
    return false;
  }
}

/**
 * Logs only non-PHI operational metadata (no patient names, phones, or medical data).
 */
export function logOperationalEvent(event: {
  level: 'info' | 'warn' | 'error';
  code: string;
  requestId: string;
  route: string;
  actorRole?: string;
}): void {
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    ...event,
  });
  if (event.level === 'error') {
    console.error(line);
  } else if (event.level === 'warn') {
    console.warn(line);
  } else {
    console.info(line);
  }
}

/**
 * Optional external error-reporting hook (e.g., Sentry captureException stub).
 * Never forwards patient identifiers, phone numbers, or clinical payloads.
 */
export function reportOperationalError(context: {
  code: string;
  route: string;
  requestId: string;
  detail?: string;
}): void {
  logOperationalEvent({
    level: 'error',
    code: context.code,
    requestId: context.requestId,
    route: context.route,
  });
  // Optional Sentry hook when integrated:
  // Sentry.captureMessage(`${context.code}:${context.route}`, { tags: { requestId: context.requestId } });
}
