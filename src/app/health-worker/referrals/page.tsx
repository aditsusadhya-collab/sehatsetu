'use client';

import React from 'react';
import { PortalShell } from '@/components/PortalShell';
import { ReferralsBoardView } from '@/components/ReferralsBoardView';

export default function HealthWorkerReferralsPage() {
  return (
    <PortalShell expectedRole="health_worker" title="Referral Follow-ups">
      {() => (
        <ReferralsBoardView
          title="Referral Follow-up Tasks"
          subtitle="Missed or overdue specialist referrals appear first so no patient is lost between the village and hospital."
          defaultTasksOnly={false}
          patientBaseHref="/health-worker/patients"
        />
      )}
    </PortalShell>
  );
}
