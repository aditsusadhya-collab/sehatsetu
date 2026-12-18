'use client';

import React, { useEffect, useState } from 'react';
import { PortalShell } from '@/components/PortalShell';
import { PatientTimelineView } from '@/components/PatientTimelineView';
import { getPatientCopy, patientEn } from '@/lib/i18n';
import type { Language } from '@/types/database';

function PatientTimelineLoader({ language }: { language: Language }) {
  const t = getPatientCopy(language).timeline;
  const [patientId, setPatientId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const errCopy = getPatientCopy(language).timeline;
    async function loadId() {
      try {
        const res = await fetch('/api/v1/patients?limit=1', { cache: 'no-store' });
        const json = await res.json();
        if (!res.ok) {
          setError(json?.message ?? errCopy.unableToLoadProfile);
          return;
        }
        const id = json.items?.[0]?.id ?? null;
        if (!id) {
          setError(errCopy.noProfileFound);
          return;
        }
        setPatientId(id);
      } catch {
        setError(errCopy.networkError);
      } finally {
        setLoading(false);
      }
    }
    loadId();
  }, [language]);

  if (loading) {
    return (
      <div className="rounded-lg border border-border bg-surface p-6 text-base text-muted">
        {t.loadingTimeline}
      </div>
    );
  }
  if (error || !patientId) {
    return (
      <div className="rounded-lg border border-status-urgent/30 bg-status-urgent-bg p-6 text-sm text-status-urgent">
        {error ?? t.profileNotFound}
      </div>
    );
  }

  return <PatientTimelineView patientId={patientId} canReview={false} language={language} />;
}

export default function PatientTimelinePage() {
  return (
    <PortalShell
      expectedRole="patient"
      title={patientEn.shell.titles.timeline}
      titleHi={getPatientCopy('hi').shell.titles.timeline}
    >
      {(actor) => <PatientTimelineLoader language={actor.language} />}
    </PortalShell>
  );
}
