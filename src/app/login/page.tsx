import React from 'react';
import { getSafeDemoAccountsForUi, isDemoModeEnabled } from '@/lib/demo-accounts';
import { LoginFormClient } from '@/components/LoginFormClient';

export const dynamic = 'force-dynamic';

export default function LoginPage() {
  const demoMode = isDemoModeEnabled();
  const demoAccounts = demoMode ? getSafeDemoAccountsForUi() : [];
  return <LoginFormClient demoMode={demoMode} demoAccounts={demoAccounts} />;
}
