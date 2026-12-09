import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { processOutboxBatch } from '@/lib/outbox';
import { checkRateLimit, rateLimitErrorResponse } from '@/lib/rate-limit';
import { apiError, createRequestId, extractClientIp } from '@/lib/security';

export async function POST(request: Request) {
  const requestId = createRequestId();
  const rl = await checkRateLimit('cron', extractClientIp(request));
  if (!rl.allowed) {
    return rateLimitErrorResponse(rl, requestId);
  }
  const secret = process.env.CRON_SECRET;

  if (!secret) {
    return apiError('MISCONFIGURED', 'CRON_SECRET is not configured', 500, requestId);
  }

  const header = request.headers.get('authorization') ?? '';
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(header);
  const b = Buffer.from(expected);

  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return apiError('UNAUTHORIZED', 'Invalid cron authorization', 401, requestId);
  }

  const summary = await processOutboxBatch(10);
  return NextResponse.json({ ok: true, ...summary, requestId });
}
