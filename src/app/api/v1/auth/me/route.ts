import { NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth';
import { isDemoModeEnabled } from '@/lib/demo-accounts';
import { apiError, createRequestId } from '@/lib/security';

export async function GET() {
  const requestId = createRequestId();
  const auth = await authenticateRequest({ allowPendingStaff: true, skipMfaCheck: true });

  if (!auth.ok) {
    return apiError(auth.code, auth.message, auth.status, requestId);
  }

  const { actor } = auth;
  return NextResponse.json({
    userId: actor.userId,
    role: actor.role,
    status: actor.status,
    fullName: actor.fullName,
    language: actor.language,
    villageIds: actor.villageIds,
    staffVerifiedAt: actor.staffVerifiedAt,
    mfaRequired: (actor.role === 'admin' || actor.role === 'doctor') && actor.aal !== 'aal2',
    division: actor.division ?? null,
    displayCode: actor.displayCode ?? null,
    patientCode: actor.patientCode ?? null,
    demoMode: isDemoModeEnabled(),
  });
}
