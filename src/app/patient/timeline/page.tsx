'use client';

import React, { useEffect, useState } from 'react';
import { PortalShell } from '@/components/PortalShell';
import { PatientTimelineView } from '@/components/PatientTimelineView';

function PatientTimelineLoader() {
  const [patientId, setPatientId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadId() {
      try {
        const res = await fetch('/api/v1/patients?limit=1', { cache: 'no-store' });
        const json = await res.json();
        if (!res.ok) {
          setError(json?.message ?? 'Unable to load patient profile');
          return;
        }
        const id = json.items?.[0]?.id ?? null;
        if (!id) {
          setError('No patient profile found');
          return;
        }
        setPatientId(id);
      } catch {
        setError('Network error');
      } finally {
        setLoading(false);
      }
    }
    loadId();
  }, []);

  if (loading) {
    return (
      <div className="rounded-lg border border-border bg-surface p-6 text-base text-muted">
        Loading your timeline...
      </div>
    );
  }
  if (error || !patientId) {
    return (
      <div className="rounded-lg border border-status-urgent/30 bg-status-urgent-bg p-6 text-sm text-status-urgent">
        {error ?? 'Patient profile not found'}
      </div>
    );
  }

  return <PatientTimelineView patientId={patientId} canReview={false} />;
}

export default function PatientTimelinePage() {
  return (
    <PortalShell expectedRole="patient" title="Timeline">
      {() => <PatientTimelineLoader />}
    </PortalShell>
  );
}
