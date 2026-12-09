'use client';

import React, { use } from 'react';
import Link from 'next/link';
import { PortalShell } from '@/components/PortalShell';
import { PatientTimelineView } from '@/components/PatientTimelineView';

export default function HealthWorkerPatientDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);

  return (
    <PortalShell expectedRole="health_worker" title="Patient Timeline">
      {() => (
        <div className="space-y-4">
          <Link
            href="/health-worker"
            className="inline-flex min-h-11 items-center rounded-md border border-border bg-surface px-4 text-sm text-ink"
          >
            Back to Village Patients
          </Link>
          <PatientTimelineView patientId={id} canReview={true} />
        </div>
      )}
    </PortalShell>
  );
}
