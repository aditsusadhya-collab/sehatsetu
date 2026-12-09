import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { processOutboxBatch } from '@/lib/outbox';
import { checkRateLimit, rateLimitErrorResponse } from '@/lib/rate-limit';
import { apiError, createRequestId, extractClientIp, reportOperationalError } from '@/lib/security';

async function handleCronProcess(request: Request) {
  const requestId = createRequestId();
  const rl = await checkRateLimit('cron', extractClientIp(request));
  if (!rl.allowed) {
    return rateLimitErrorResponse(rl, requestId);
  }

  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 32) {
    return apiError('MISCONFIGURED', 'CRON_SECRET is not configured securely', 500, requestId);
  }

  const header = request.headers.get('authorization') ?? '';
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(header);
  const b = Buffer.from(expected);

  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return apiError('UNAUTHORIZED', 'Invalid cron authorization', 401, requestId);
  }

  try {
    const summary = await processOutboxBatch(10);
    if (summary.deadLettered > 0) {
      reportOperationalError({
        code: 'OUTBOX_DEAD_LETTERED',
        route: '/api/v1/jobs/process',
        requestId,
      });
    }
    return NextResponse.json({ ok: true, ...summary, requestId });
  } catch {
    reportOperationalError({
      code: 'OUTBOX_BATCH_FAILED',
      route: '/api/v1/jobs/process',
      requestId,
    });
    return apiError('CRON_FAILED', 'Unable to process outbox jobs', 500, requestId);
  }
}

export async function GET(request: Request) {
  return handleCronProcess(request);
}

export async function POST(request: Request) {
  return handleCronProcess(request);
}
