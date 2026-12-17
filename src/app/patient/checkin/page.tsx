'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { PortalShell } from '@/components/PortalShell';
import { StatusBadge } from '@/components/StatusBadge';
import { getOfflineSubmitErrorMessage, isDeviceOffline } from '@/lib/i18n';
import { URGENT_SYMPTOMS } from '@/lib/clinical/alerts';

interface CheckinHistoryItem {
  id: string;
  dueOn: string;
  summary: string | null;
  sideEffects: string[];
  status: string;
  createdAt: string;
}

function PatientCheckinContent() {
  const [history, setHistory] = useState<CheckinHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [medicinesTaken, setMedicinesTaken] = useState<'all' | 'most' | 'missed_some' | 'none'>('all');
  const [sideEffectsText, setSideEffectsText] = useState('');
  const [selectedSymptoms, setSelectedSymptoms] = useState<string[]>([]);
  const [newProblems, setNewProblems] = useState('');
  const [alertFollowup, setAlertFollowup] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [urgentBanner, setUrgentBanner] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const fetchHistory = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/checkins?limit=10', { cache: 'no-store' });
      const json = await res.json();
      if (res.ok) {
        setHistory((json.items ?? []) as CheckinHistoryItem[]);
      }
    } catch {
      // Offline still allows viewing 108/112 emergency numbers
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void fetchHistory();
    });
    return () => {
      active = false;
    };
  }, [fetchHistory]);

  function loadHistory() {
    setLoading(true);
    void fetchHistory();
  }

  function toggleSymptom(symptom: string) {
    setSelectedSymptoms((prev) =>
      prev.includes(symptom) ? prev.filter((s) => s !== symptom) : [...prev, symptom]
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    setUrgentBanner(null);

    if (isDeviceOffline()) {
      setError(
        getOfflineSubmitErrorMessage(
          'If you have chest pain, breathlessness, weakness, confusion, or fainting, call 108 / 112 now.'
        )
      );
      setSubmitting(false);
      return;
    }

    const sideEffects = sideEffectsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      const res = await fetch('/api/v1/checkins/new', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: JSON.stringify({
          medicinesTaken,
          sideEffects,
          symptoms: selectedSymptoms,
          newProblems,
          alertFollowup,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.message ?? 'Unable to submit check-in');
        return;
      }

      if (json.callEmergency) {
        setUrgentBanner(
          `Call 108 / 112 now — urgent symptoms reported (${(json.urgentSymptoms as string[]).join(', ')}). Your health worker and doctor have been alerted.`
        );
      } else {
        setSuccess('7-day check-in submitted. Your doctor will see this on your summary.');
      }

      setSideEffectsText('');
      setSelectedSymptoms([]);
      setNewProblems('');
      setAlertFollowup('');
      await loadHistory();
    } catch {
      setError(
        getOfflineSubmitErrorMessage(
          'If you have chest pain, breathlessness, weakness, confusion, or fainting, call 108 / 112 now.'
        )
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="rounded-lg border border-status-urgent/40 bg-status-urgent-bg p-4">
        <p className="font-semibold text-status-urgent">
          Urgent symptoms? Call <a href="tel:108" className="underline">108</a> /{' '}
          <a href="tel:112" className="underline">112</a> immediately.
        </p>
      </div>

      {urgentBanner && (
        <div className="rounded-lg border-2 border-status-urgent bg-status-urgent-bg p-5">
          <div className="mb-2 flex items-center gap-2">
            <StatusBadge tone="urgent" label="URGENT SYMPTOMS" />
            <span className="text-lg font-semibold text-status-urgent">Call 108 / 112 now</span>
          </div>
          <p className="text-base text-ink">{urgentBanner}</p>
        </div>
      )}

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

      <form onSubmit={handleSubmit} className="space-y-4 rounded-lg border border-border bg-surface p-6">
        <h1 className="text-xl font-semibold text-ink">7-Day Health Check-in</h1>

        <div>
          <label htmlFor="ci-meds" className="mb-1 block text-sm font-medium text-ink">
            1. Did you take your prescribed medicines this week?
          </label>
          <select
            id="ci-meds"
            value={medicinesTaken}
            onChange={(e) => setMedicinesTaken(e.target.value as 'all' | 'most' | 'missed_some' | 'none')}
            className="min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
          >
            <option value="all">Yes, took all doses</option>
            <option value="most">Took most doses</option>
            <option value="missed_some">Missed several doses</option>
            <option value="none">Did not take medicines</option>
          </select>
        </div>

        <div>
          <label htmlFor="ci-side" className="mb-1 block text-sm font-medium text-ink">
            2. Any side effects? (comma separated, optional)
          </label>
          <input
            id="ci-side"
            type="text"
            value={sideEffectsText}
            onChange={(e) => setSideEffectsText(e.target.value)}
            placeholder="e.g. mild dizziness, nausea"
            className="min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
          />
        </div>

        <div>
          <p className="mb-2 text-sm font-medium text-ink">
            3. Are you having any of these urgent symptoms?
          </p>
          <div className="flex flex-wrap gap-2">
            {URGENT_SYMPTOMS.map((symptom) => (
              <label
                key={symptom}
                className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-border bg-canvas px-3 text-sm text-ink"
              >
                <input
                  type="checkbox"
                  checked={selectedSymptoms.includes(symptom)}
                  onChange={() => toggleSymptom(symptom)}
                />
                <span>{symptom}</span>
              </label>
            ))}
          </div>
        </div>

        <div>
          <label htmlFor="ci-new" className="mb-1 block text-sm font-medium text-ink">
            4. Any new health problems or notes?
          </label>
          <textarea
            id="ci-new"
            rows={2}
            value={newProblems}
            onChange={(e) => setNewProblems(e.target.value)}
            className="w-full rounded-md border border-border bg-surface p-3 text-base text-ink"
          />
        </div>

        <div>
          <label htmlFor="ci-alert" className="mb-1 block text-sm font-medium text-ink">
            5. If you had an alert recently, what happened?
          </label>
          <input
            id="ci-alert"
            type="text"
            value={alertFollowup}
            onChange={(e) => setAlertFollowup(e.target.value)}
            className="min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="min-h-11 w-full rounded-md bg-primary px-4 text-base font-medium text-white disabled:opacity-60"
        >
          {submitting ? 'Submitting...' : 'Submit Weekly Check-in'}
        </button>
      </form>

      <div className="space-y-3">
        <h2 className="text-lg font-semibold text-ink">Past Check-ins</h2>
        {loading ? (
          <p className="text-sm text-muted">Loading check-ins...</p>
        ) : history.length === 0 ? (
          <p className="text-sm text-muted">No check-ins submitted yet.</p>
        ) : (
          history.map((c) => (
            <div key={c.id} className="rounded-lg border border-border bg-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-ink">{c.dueOn}</span>
                <StatusBadge tone="ok" label={c.status} />
              </div>
              {c.summary && <p className="mt-1 text-sm text-muted">{c.summary}</p>}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export default function PatientCheckinPage() {
  return (
    <PortalShell expectedRole="patient" title="Weekly Check-in">
      {() => <PatientCheckinContent />}
    </PortalShell>
  );
}
