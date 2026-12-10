import { NextResponse } from 'next/server';
import { BRAND } from '@/lib/brand';
import { createRequestId } from '@/lib/security';

export async function GET() {
  const requestId = createRequestId();
  return NextResponse.json({ status: 'ok', service: BRAND.slug, requestId });
}
