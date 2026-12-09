'use client';

import React from 'react';
import { PortalShell } from '@/components/PortalShell';
import { ReferralsBoardView } from '@/components/ReferralsBoardView';

export default function DoctorReferralsPage() {
  return (
    <PortalShell expectedRole="doctor" title="Referrals">
      {() => (
        <ReferralsBoardView
          title="Specialist Referral Tracking"
          subtitle="Track every referral from creation through specialist visit, report receipt, and closure with outcome notes."
          defaultTasksOnly={false}
          patientBaseHref="/doctor/patients"
        />
      )}
    </PortalShell>
  );
}
