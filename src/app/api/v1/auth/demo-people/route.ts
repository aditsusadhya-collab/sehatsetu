import { NextResponse } from 'next/server';
import { isDemoModeEnabled } from '@/lib/demo-accounts';
import { fetchLiveDemoPeople, normalizeDemoQueryRole } from '@/lib/demo-people';
import { checkRateLimit, rateLimitErrorResponse } from '@/lib/rate-limit';
import {
  apiError,
  createRequestId,
  extractClientIp,
  logOperationalEvent,
  verifySameOrigin,
} from '@/lib/security';

function hasSameOriginHeaderForGet(request: Request): boolean {
  if (!verifySameOrigin(request)) return false;
  const origin = request.headers.get('origin');
  if (!origin) return true;

  try {
    const reqOrigin = new URL(request.url).origin;
    if (origin === reqOrigin) return true;
  } catch {
    // Ignore malformed request URL
  }

  const appUrl = process.env.APP_URL;
  if (appUrl) {
    try {
      if (origin === new URL(appUrl).origin) return true;
    } catch {
      // Ignore malformed APP_URL
    }
  }
  return false;
}

export async function GET(request: Request) {
  const requestId = createRequestId();

  if (!isDemoModeEnabled()) {
    return apiError('NOT_FOUND', 'Demo mode is disabled', 404, requestId);
  }

  if (!hasSameOriginHeaderForGet(request)) {
    return apiError('CSRF_FORBIDDEN', 'Invalid request origin', 403, requestId);
  }

  const rl = await checkRateLimit('public', extractClientIp(request));
  if (!rl.allowed) {
    return rateLimitErrorResponse(rl, requestId, 'Too many demo directory requests');
  }

  const url = new URL(request.url);
  const rawRole = url.searchParams.get('role');
  const normalizedRole = normalizeDemoQueryRole(rawRole);
  if (!normalizedRole) {
    return apiError(
      'VALIDATION_ERROR',
      'Specify role as patient, doctor, health_worker, pharmacy, or admin',
      400,
      requestId
    );
  }

  try {
    const result = await fetchLiveDemoPeople({ role: normalizedRole });
    if (result.people.length === 0) {
      return NextResponse.json({
        role: rawRole ?? normalizedRole,
        items: [],
        message: 'Demo data not found. Run the seed.',
      });
    }

    return NextResponse.json({
      role: rawRole ?? normalizedRole,
      items: result.people,
    });
  } catch {
    logOperationalEvent({
      level: 'error',
      code: 'DEMO_PEOPLE_DB_ERROR',
      requestId,
      route: '/api/v1/auth/demo-people',
    });
    return apiError(
      'DEMO_DB_UNAVAILABLE',
      'Demo data not found. Run the seed.',
      503,
      requestId
    );
  }
}
