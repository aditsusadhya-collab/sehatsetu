'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { PortalShell, type CurrentActor } from '@/components/PortalShell';
import { StatusBadge } from '@/components/StatusBadge';

interface QueueItem {
  patientId: string;
  fullName: string;
  villageName: string;
  dob: string | null;
  sex: string | null;
  appointmentId: string | null;
  appointmentSlot: string | null;
  appointmentStatus: string | null;
  urgentAlerts: number;
  watchAlerts: number;
  recentVitals15d: number;
}

interface UpcomingVisit {
  id: string;
  villageName: string;
  date: string;
  status: string;
}

function DoctorQueueContent({ actor }: { actor: CurrentActor }) {
  const [items, setItems] = useState<QueueItem[]>([]);
  const [visits, setVisits] = useState<UpcomingVisit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchQueue = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/doctor/queue?limit=30', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.message ?? 'Unable to load visit queue');
        return;
      }
      setError(null);
      setItems((json.items ?? []) as QueueItem[]);
      setVisits((json.visits ?? []) as UpcomingVisit[]);
    } catch {
      setError('Network error loading visit queue');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void fetchQueue();
    });
    return () => {
      active = false;
    };
  }, [fetchQueue]);

  async function loadQueue() {
    setLoading(true);
    setError(null);
    await fetchQueue();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface p-5">
        <div>
          <h1 className="font-serif text-xl font-bold text-primary-dark">
            Visit-Day Patient Queue — {actor.fullName}
            {actor.displayCode ? ` (${actor.displayCode})` : ''}
          </h1>
          <p className="text-sm text-muted">
            {actor.division ? `${actor.division} · ` : ''}
            Patients with urgent alerts or booked visits appear at the top.
          </p>
        </div>
        <button
          type="button"
          onClick={loadQueue}
          className="min-h-11 rounded-md border border-border bg-surface px-4 text-sm text-ink"
        >
          Refresh
        </button>
      </div>

      {visits.length > 0 && (
        <div className="rounded-lg border border-border bg-surface p-4">
          <h2 className="mb-2 text-sm font-medium text-ink">Scheduled Village Visits</h2>
          <div className="flex flex-wrap gap-2">
            {visits.map((v) => (
              <span
                key={v.id}
                className="rounded-md border border-border bg-canvas px-3 py-1.5 text-xs text-ink"
              >
                {v.villageName}: {v.date} ({v.status})
              </span>
            ))}
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-md border border-status-urgent/30 bg-status-urgent-bg p-4 text-sm text-status-urgent">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-lg border border-border bg-surface p-6 text-base text-muted">
          Loading queue...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-border bg-surface p-6 text-base text-muted">
          No patients in your assigned villages yet.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((q) => (
            <div
              key={q.patientId}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface p-4"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-medium text-ink">{q.fullName}</h3>
                  {q.urgentAlerts > 0 && (
                    <StatusBadge tone="urgent" label={`${q.urgentAlerts} Urgent Alert`} />
                  )}
                  {q.watchAlerts > 0 && (
                    <StatusBadge tone="warn" label={`${q.watchAlerts} Watch`} />
                  )}
                  {q.appointmentId && (
                    <StatusBadge tone="ok" label={`Booked ${q.appointmentStatus ?? ''}`} />
                  )}
                </div>
                <p className="mt-1 text-sm text-muted">
                  {q.villageName} · Since last visit (15d): {q.recentVitals15d} vitals, {q.urgentAlerts} urgent / {q.watchAlerts} watch alerts · DOB: {q.dob ?? 'N/A'}
                </p>
              </div>
              <Link
                href={
                  q.appointmentId
                    ? `/doctor/patients/${q.patientId}?appointmentId=${q.appointmentId}`
                    : `/doctor/patients/${q.patientId}`
                }
                className="inline-flex min-h-11 items-center rounded-md bg-primary px-4 text-sm font-medium text-white"
              >
                Start Visit
              </Link>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function DoctorQueuePage() {
  return (
    <PortalShell expectedRole="doctor" title="Visit Queue">
      {(actor) => <DoctorQueueContent actor={actor} />}
    </PortalShell>
  );
}
