'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Icon } from '@/components/Icon';
import { AnimatedList } from '@/components/motion/AnimatedList';
import { Stepper } from '@/components/motion/Stepper';
import { StatusBadge } from '@/components/StatusBadge';
import { useLivePolling } from '@/lib/hooks/useLivePolling';
import type { ReferralStatus } from '@/lib/clinical/referrals';

interface ReferralItem {
  id: string;
  patientId: string;
  patientName: string;
  facility: string;
  speciality: string;
  urgency: 'routine' | 'urgent' | 'emergency';
  dueBy: string;
  status: ReferralStatus;
  outcomeNote: string | null;
  isOverdue: boolean;
  needsFollowUp: boolean;
  events: Array<{
    id: string;
    fromStatus: string | null;
    toStatus: string;
    note: string | null;
    createdAt: string;
  }>;
}

const NEXT_STATUS_OPTIONS: Record<ReferralStatus, ReferralStatus[]> = {
  created: ['booked', 'visited', 'missed', 'cancelled'],
  booked: ['visited', 'missed', 'cancelled'],
  visited: ['report_received', 'closed', 'missed', 'cancelled'],
  report_received: ['closed', 'cancelled'],
  missed: ['booked', 'visited', 'report_received', 'closed', 'cancelled'],
  closed: [],
  cancelled: [],
};

export function ReferralsBoardView({
  title,
  subtitle,
  defaultTasksOnly,
  patientBaseHref,
}: {
  title: string;
  subtitle: string;
  defaultTasksOnly: boolean;
  patientBaseHref: '/doctor/patients' | '/health-worker/patients';
}) {
  const [items, setItems] = useState<ReferralItem[]>([]);
  const [tasksOnly, setTasksOnly] = useState(defaultTasksOnly);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [targetStatus, setTargetStatus] = useState<Record<string, ReferralStatus>>({});
  const [outcomeNotes, setOutcomeNotes] = useState<Record<string, string>>({});
  const [stepNotes, setStepNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const fetchReferrals = useCallback(async () => {
    try {
      const qs = tasksOnly ? '?tasksOnly=true&limit=50' : '?limit=50';
      const res = await fetch(`/api/v1/referrals${qs}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.message ?? 'Unable to load referrals');
        return;
      }
      const list = (json.items ?? []) as ReferralItem[];
      setError(null);
      setItems(list);
      const defaults: Record<string, ReferralStatus> = {};
      for (const r of list) {
        const nextOpts = NEXT_STATUS_OPTIONS[r.status];
        if (nextOpts.length > 0) defaults[r.id] = nextOpts[0]!;
      }
      setTargetStatus(defaults);
    } catch {
      setError('Network error loading referrals');
    } finally {
      setLoading(false);
    }
  }, [tasksOnly]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void fetchReferrals();
    });
    return () => {
      active = false;
    };
  }, [fetchReferrals]);

  function refreshReferrals() {
    setLoading(true);
    setError(null);
    void fetchReferrals().then(markUpdated);
  }

  const { lastUpdatedLabel, intervalSeconds, markUpdated } = useLivePolling(fetchReferrals);

  async function submitTransition(item: ReferralItem) {
    const next = targetStatus[item.id];
    if (!next) return;
    setBusyId(item.id);
    setError(null);
    setSuccess(null);

    try {
      const res = await fetch(`/api/v1/referrals/${item.id}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: JSON.stringify({
          status: next,
          note: stepNotes[item.id] ?? '',
          outcomeNote: outcomeNotes[item.id] ?? '',
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.message ?? 'Unable to update referral');
        return;
      }
      setSuccess(`Referral for ${item.patientName} updated to ${json.toStatus}.`);
      await fetchReferrals();
    } catch {
      setError('Network error updating referral');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface p-5">
        <div>
          <h1 className="flex items-center gap-2 font-serif text-xl font-bold text-primary-dark">
            <Icon name="referrals" size={20} />
            <span>{title}</span>
          </h1>
          <p className="text-sm text-muted">
            {subtitle}
            {lastUpdatedLabel && (
              <span className="ml-2 font-mono text-xs text-primary-dark tabular-nums">
                · Updated {lastUpdatedLabel} (updates every {intervalSeconds}s)
              </span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTasksOnly((v) => !v)}
            className="min-h-11 rounded border border-border-strong bg-canvas px-3 text-sm text-ink hover:bg-primary-soft"
          >
            {tasksOnly ? 'Show All Referrals' : 'Missed & Overdue Tasks Only'}
          </button>
          <button
            type="button"
            onClick={refreshReferrals}
            className="min-h-11 rounded border border-border-strong bg-surface px-3 text-sm text-ink hover:bg-canvas"
          >
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-status-urgent/30 bg-status-urgent-bg p-4 text-sm text-status-urgent">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-md border border-status-ok/30 bg-status-ok-bg p-4 text-sm text-status-ok">
          {success}
        </div>
      )}

      {loading ? (
        <div className="rounded-lg border border-border bg-surface p-6 text-base text-muted">
          Loading referrals...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-border bg-surface p-6 text-base text-muted">
          {tasksOnly
            ? 'No missed or overdue referrals right now.'
            : 'No specialist referrals recorded yet.'}
        </div>
      ) : (
        <AnimatedList className="space-y-4">
          {items.map((item) => {
          const nextOpts = NEXT_STATUS_OPTIONS[item.status];
          const chosenNext = targetStatus[item.id] ?? nextOpts[0];

          return (
            <div key={item.id} className="rounded-md border border-border bg-surface p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="font-serif text-lg font-medium text-ink">
                    {item.patientName} — {item.speciality}
                  </h2>
                  <p className="text-sm text-muted">
                    Facility: {item.facility} · Due by: <span className="font-mono tabular-nums">{item.dueBy}</span>
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {item.needsFollowUp && (
                    <StatusBadge tone="urgent" label="Follow-up Task" />
                  )}
                  <StatusBadge
                    tone={
                      item.urgency === 'emergency'
                        ? 'urgent'
                        : item.urgency === 'urgent'
                        ? 'warn'
                        : 'neutral'
                    }
                    label={item.urgency}
                  />
                  <StatusBadge
                    tone={
                      item.status === 'closed'
                        ? 'ok'
                        : item.status === 'missed'
                        ? 'urgent'
                        : 'warn'
                    }
                    label={item.status}
                  />
                </div>
              </div>

              <Stepper
                steps={[
                  { key: 'created', label: 'Created' },
                  { key: 'booked', label: 'Booked' },
                  { key: 'visited', label: 'Visited' },
                  { key: 'report_received', label: 'Report Received' },
                  { key: 'closed', label: 'Closed' },
                ]}
                currentKey={item.status}
                terminalStatus={
                  item.status === 'missed' || item.status === 'cancelled' ? item.status : null
                }
                ariaLabel={`Referral timeline for ${item.patientName}`}
              />

              {item.outcomeNote && (
                <p className="rounded border border-border bg-canvas p-2 text-sm text-ink">
                  <strong>Outcome note:</strong> {item.outcomeNote}
                </p>
              )}

              {item.events.length > 0 && (
                <div className="space-y-1 text-xs text-muted">
                  {item.events.map((ev) => (
                    <p key={ev.id}>
                      {new Date(ev.createdAt).toLocaleDateString()}: {ev.fromStatus ?? 'start'} &rarr;{' '}
                      <strong>{ev.toStatus}</strong>
                      {ev.note ? ` (${ev.note})` : ''}
                    </p>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-2">
                <Link
                  href={`${patientBaseHref}/${item.patientId}`}
                  className="inline-flex min-h-11 items-center rounded-md border border-border bg-canvas px-3 text-sm font-medium text-primary"
                >
                  Open Patient
                </Link>

                {nextOpts.length > 0 && (
                  <>
                    <select
                      value={chosenNext}
                      onChange={(e) =>
                        setTargetStatus((prev) => ({
                          ...prev,
                          [item.id]: e.target.value as ReferralStatus,
                        }))
                      }
                      className="min-h-11 rounded-md border border-border bg-surface px-2 text-sm text-ink"
                    >
                      {nextOpts.map((st) => (
                        <option key={st} value={st}>
                          Move to: {st}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={stepNotes[item.id] ?? ''}
                      onChange={(e) =>
                        setStepNotes((prev) => ({ ...prev, [item.id]: e.target.value }))
                      }
                      placeholder="Progress note (optional)"
                      className="min-h-11 flex-1 rounded-md border border-border bg-surface px-3 text-sm text-ink"
                    />
                    {chosenNext === 'closed' && (
                      <input
                        type="text"
                        required
                        value={outcomeNotes[item.id] ?? ''}
                        onChange={(e) =>
                          setOutcomeNotes((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                        placeholder="Outcome note (required to close)"
                        className="min-h-11 flex-1 rounded-md border border-primary bg-surface px-3 text-sm text-ink"
                      />
                    )}
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => submitTransition(item)}
                      className="min-h-11 rounded-md bg-primary px-4 text-sm font-medium text-white disabled:opacity-60"
                    >
                      {busyId === item.id ? 'Updating...' : 'Update Status'}
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        })}
        </AnimatedList>
      )}
    </div>
  );
}
