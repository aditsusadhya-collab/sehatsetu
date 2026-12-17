import React from 'react';
import { getAlertEscalationMinutes } from '@/lib/clinical/alerts';
import { DEMO_CONDITION_COUNT, DEMO_SECTOR_COUNT, VISIT_CYCLE_DAYS } from '@/lib/demo-catalog';
import { getSafeDemoAccountsForUi, isDemoModeEnabled } from '@/lib/demo-accounts';
import { LandingPageClient } from '@/components/LandingPageClient';

export const dynamic = 'force-dynamic';

export default function LandingPage() {
  const escalationMinutes = getAlertEscalationMinutes();
  const demoMode = isDemoModeEnabled();
  const demoAccounts = demoMode ? getSafeDemoAccountsForUi() : [];
  return (
    <LandingPageClient
      escalationMinutes={escalationMinutes}
      sectorCount={DEMO_SECTOR_COUNT}
      visitCycleDays={VISIT_CYCLE_DAYS}
      conditionCount={DEMO_CONDITION_COUNT}
      demoMode={demoMode}
      demoAccounts={demoAccounts}
    />
  );
}
