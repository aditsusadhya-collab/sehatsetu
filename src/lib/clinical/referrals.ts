export type ReferralStatus =
  | 'created'
  | 'booked'
  | 'visited'
  | 'report_received'
  | 'closed'
  | 'missed'
  | 'cancelled';

const ALLOWED_TRANSITIONS: Record<ReferralStatus, readonly ReferralStatus[]> = {
  created: ['booked', 'visited', 'missed', 'cancelled'],
  booked: ['visited', 'missed', 'cancelled'],
  visited: ['report_received', 'closed', 'missed', 'cancelled'],
  report_received: ['closed', 'cancelled'],
  missed: ['booked', 'visited', 'report_received', 'closed', 'cancelled'],
  closed: [],
  cancelled: [],
};

export function canTransitionReferral(
  fromStatus: ReferralStatus,
  toStatus: ReferralStatus
): boolean {
  return ALLOWED_TRANSITIONS[fromStatus].includes(toStatus);
}

export function validateReferralClose(
  toStatus: ReferralStatus,
  outcomeNote?: string | null
): { ok: true } | { ok: false; message: string } {
  if (toStatus === 'closed' && (!outcomeNote || outcomeNote.trim().length < 3)) {
    return {
      ok: false,
      message: 'A referral cannot close without an outcome note',
    };
  }
  return { ok: true };
}

export function isReferralOverdue(
  dueBy: string,
  status: ReferralStatus,
  todayIso: string = new Date().toISOString().slice(0, 10)
): boolean {
  if (status === 'closed' || status === 'cancelled') {
    return false;
  }
  return status === 'missed' || dueBy < todayIso;
}
