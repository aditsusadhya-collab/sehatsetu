import { NextResponse } from 'next/server';
import { createRequestId } from '@/lib/security';

export async function GET() {
  const requestId = createRequestId();
  return NextResponse.json({ status: 'ok', service: 'sehatsetu', requestId });
}
