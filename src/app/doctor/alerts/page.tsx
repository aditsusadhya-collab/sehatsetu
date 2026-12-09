'use client';

import React from 'react';
import { PortalShell } from '@/components/PortalShell';
import { AlertsQueueView } from '@/components/AlertsQueueView';

export default function DoctorAlertsPage() {
  return (
    <PortalShell expectedRole="doctor" title="Alerts">
      {() => <AlertsQueueView patientBaseHref="/doctor/patients" />}
    </PortalShell>
  );
}
