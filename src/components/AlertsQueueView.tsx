'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Icon } from '@/components/Icon';
import { AnimatedList } from '@/components/motion/AnimatedList';
import { StatusBadge } from '@/components/StatusBadge';
import { DEFAULT_ALERT_ESCALATION_MINUTES } from '@/lib/clinical/alerts';
import { useLivePolling } from '@/lib/hooks/useLivePolling';

export interface AlertNotificationStatus {
  status: 'sent' | 'failed';
  channel: string | null;
  at: string;
}

export interface AlertRow {
  id: string;
  patientId: string;
  patientName: string;
  severity: 'watch' | 'urgent';
  reason: string;
  status: 'open' | 'acknowledged' | 'escalated' | 'resolved';
  resolutionNote: string | null;
  escalatedAt: string | null;
  createdAt: string;
  notification?: AlertNotificationStatus | null;
}

function formatElapsedSince(isoDate: string, nowMs: number | null): string {
  if (nowMs === null) return 'just raised';
  const createdMs = Date.parse(isoDate);
  if (Number.isNaN(createdMs)) return 'just raised';
  const diffMin = Math.max(0, Math.floor((nowMs - createdMs) / 60_000));
  if (diffMin < 1) return 'just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const hours = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  return mins > 0 ? `${hours}h ${mins}m ago` : `${hours}h ago`;
}

function formatDeliveryLabel(alert: AlertRow): { text: string; delivered: boolean } | null {
  if (alert.notification?.status === 'sent') {
    const channelName =
      alert.notification.channel === 'telegram'
        ? 'Telegram'
        : alert.notification.channel === 'whatsapp_cloud'
        ? 'WhatsApp'
        : alert.notification.channel === 'stub'
        ? 'Stub'
        : 'External';
    const d = new Date(alert.notification.at);
    const hhmm = Number.isNaN(d.getTime())
      ? '--:--'
      : new Intl.DateTimeFormat('en-GB', {
          timeZone: 'Asia/Kolkata',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        })
          .format(d)
          .replace(/^24:/, '00:');
    return { text: `Notified via ${channelName} at ${hhmm}`, delivered: true };
  }
  if (alert.notification?.status === 'failed' || alert.severity === 'urgent') {
    return { text: 'Not delivered', delivered: false };
  }
  return null;
}

export function AlertsQueueView({
  patientBaseHref,
}: {
  patientBaseHref: '/doctor/patients' | '/health-worker/patients';
}) {
  const [alerts, setAlerts] = useState<AlertRow[]>([]);
  const [filterOpenOnly, setFilterOpenOnly] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [highlightedAlertId, setHighlightedAlertId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      const alertParam = new URLSearchParams(window.location.search).get('alert');
      if (alertParam) {
        setHighlightedAlertId(alertParam);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const fetchAlerts = useCallback(async () => {
    try {
      const qs = filterOpenOnly ? '?status=open,escalated,acknowledged&limit=50' : '?limit=50';
      const res = await fetch(`/api/v1/alerts${qs}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.message ?? 'Unable to load alerts');
        return;
      }
      setError(null);
      setNowMs(Date.now());
      setAlerts((json.items ?? []) as AlertRow[]);
    } catch {
      setError('Network error loading alerts');
    } finally {
      setLoading(false);
    }
  }, [filterOpenOnly]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void fetchAlerts();
    });
    return () => {
      active = false;
    };
  }, [fetchAlerts]);

  function refreshAlerts() {
    setLoading(true);
    setError(null);
    void fetchAlerts().then(markUpdated);
  }

  const { lastUpdatedLabel, intervalSeconds, markUpdated } = useLivePolling(fetchAlerts);

  const urgentBannerAlert = alerts.find(
    (a) => a.severity === 'urgent' && (a.status === 'open' || a.status === 'escalated')
  );

  async function updateAlert(alertId: string, status: 'acknowledged' | 'resolved') {
    setBusyId(alertId);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(`/api/v1/alerts/${alertId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: JSON.stringify({
          status,
          resolutionNote: status === 'resolved' ? notes[alertId] ?? '' : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.message ?? 'Unable to update alert');
        return;
      }
      setSuccess(`Alert marked ${json.status}.`);
      await fetchAlerts();
    } catch {
      setError('Network error updating alert');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface p-5">
        <div>
          <h1 className="flex items-center gap-2 font-serif text-xl font-bold text-primary-dark">
            <Icon name="urgent" size={20} className="text-status-urgent" />
            <span>Clinical Alerts</span>
          </h1>
          <p className="text-sm text-muted">
            Urgent readings and symptoms updates every {intervalSeconds} seconds (shown within {intervalSeconds} seconds). Unacknowledged urgent alerts target escalation after {DEFAULT_ALERT_ESCALATION_MINUTES} min.
            {lastUpdatedLabel && (
              <span className="ml-2 font-mono text-xs text-primary-dark tabular-nums">
                · Updated {lastUpdatedLabel}
              </span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setFilterOpenOnly((v) => !v)}
            className="min-h-11 rounded border border-border-strong bg-canvas px-3 text-sm text-ink hover:bg-primary-soft"
          >
            {filterOpenOnly ? 'Show Resolved Too' : 'Active Alerts Only'}
          </button>
          <button
            type="button"
            onClick={refreshAlerts}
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

      {urgentBannerAlert && (
        <div
          role="alert"
          className="w-full rounded-lg border-2 border-status-urgent bg-status-urgent-bg p-4 text-status-urgent"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <p className="text-xs font-bold uppercase tracking-wide">
                Urgent Alert · Raised {formatElapsedSince(urgentBannerAlert.createdAt, nowMs)}
              </p>
              <p className="text-base font-semibold text-ink">
                {urgentBannerAlert.patientName} — {urgentBannerAlert.reason}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busyId === urgentBannerAlert.id}
                onClick={() => updateAlert(urgentBannerAlert.id, 'acknowledged')}
                className="min-h-11 rounded-md bg-status-urgent px-5 text-sm font-semibold text-white disabled:opacity-60"
              >
                Acknowledge
              </button>
              <Link
                href={`${patientBaseHref}/${urgentBannerAlert.patientId}`}
                className="inline-flex min-h-11 items-center justify-center rounded-md border border-status-urgent/40 bg-surface px-4 text-sm font-medium text-ink"
              >
                Open Patient Record
              </Link>
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <div className="rounded-lg border border-border bg-surface p-6 text-base text-muted">
          Loading alerts...
        </div>
      ) : alerts.length === 0 ? (
        <div className="rounded-lg border border-border bg-surface p-6 text-base text-muted">
          No alerts matching this filter.
        </div>
      ) : (
        <AnimatedList className="space-y-4">
          {alerts.map((a) => {
            const delivery = formatDeliveryLabel(a);
            const isHighlighted = highlightedAlertId === a.id;
            return (
          <div
            key={a.id}
            className={`rounded-lg border bg-surface p-5 space-y-3 ${
              isHighlighted ? 'border-status-urgent ring-2 ring-status-urgent/30' : 'border-border'
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-medium text-ink">{a.patientName}</h2>
                <p className="text-base text-ink">{a.reason}</p>
                <p className="text-xs text-muted">
                  Raised: {new Date(a.createdAt).toLocaleString()}
                  {a.escalatedAt ? ` · Escalated: ${new Date(a.escalatedAt).toLocaleString()}` : ''}
                </p>
                {delivery && (
                  <p
                    className={`mt-1 text-xs font-medium ${
                      delivery.delivered ? 'text-status-ok' : 'text-status-urgent'
                    }`}
                  >
                    {delivery.text}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <StatusBadge
                  tone={a.severity === 'urgent' ? 'urgent' : 'warn'}
                  label={a.severity === 'urgent' ? 'Urgent' : 'Watch'}
                />
                <StatusBadge
                  tone={
                    a.status === 'resolved'
                      ? 'ok'
                      : a.status === 'escalated' || a.status === 'open'
                      ? 'urgent'
                      : 'warn'
                  }
                  label={a.status}
                />
              </div>
            </div>

            {a.resolutionNote && (
              <p className="rounded bg-canvas p-2 text-sm text-muted">
                Resolution note: {a.resolutionNote}
              </p>
            )}

            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
              <Link
                href={`${patientBaseHref}/${a.patientId}`}
                className="inline-flex min-h-11 items-center justify-center rounded-md border border-border bg-canvas px-4 text-sm font-medium text-primary"
              >
                Open Patient Record
              </Link>

              {a.status !== 'resolved' && (
                <>
                  {(a.status === 'open' || a.status === 'escalated') && (
                    <button
                      type="button"
                      disabled={busyId === a.id}
                      onClick={() => updateAlert(a.id, 'acknowledged')}
                      className="min-h-11 rounded-md bg-primary px-4 text-sm font-medium text-white disabled:opacity-60"
                    >
                      Acknowledge
                    </button>
                  )}
                  <input
                    type="text"
                    value={notes[a.id] ?? ''}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [a.id]: e.target.value }))}
                    placeholder="Resolution note..."
                    className="min-h-11 flex-1 rounded-md border border-border bg-surface px-3 text-sm text-ink"
                  />
                  <button
                    type="button"
                    disabled={busyId === a.id}
                    onClick={() => updateAlert(a.id, 'resolved')}
                    className="min-h-11 rounded-md border border-status-ok/40 bg-status-ok-bg px-4 text-sm font-medium text-status-ok disabled:opacity-60"
                  >
                    Resolve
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
