import React from 'react';
import { getAlertEscalationMinutes } from '@/lib/clinical/alerts';
import { LandingPageClient } from '@/components/LandingPageClient';

export const dynamic = 'force-dynamic';

export default function LandingPage() {
  const escalationMinutes = getAlertEscalationMinutes();
  return <LandingPageClient escalationMinutes={escalationMinutes} />;
}
