import React from 'react';
import { isDemoModeEnabled } from '@/lib/demo-accounts';
import { LoginFormClient } from '@/components/LoginFormClient';

export const dynamic = 'force-dynamic';

export default function LoginPage() {
  const demoMode = isDemoModeEnabled();
  return <LoginFormClient demoMode={demoMode} />;
}
