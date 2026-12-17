'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Icon } from '@/components/Icon';
import { PortalShell, type CurrentActor } from '@/components/PortalShell';
import { StatusBadge } from '@/components/StatusBadge';
import { LIVE_POLLING_INTERVAL_SECONDS } from '@/lib/hooks/useLivePolling';

interface PatientProfile {
  id: string;
  fullName: string | null;
  villageId: string;
  dob: string | null;
  sex: string | null;
  bloodGroup: string | null;
  hasQr: boolean;
}

interface SummarySnippet {
  encounters: Array<{ id: string; diagnosis: string; followUpOn: string | null; createdAt: string }>;
  prescriptions: Array<{
    id: string;
    status: string;
    createdAt: string;
    items: Array<{ id: string; genericName: string; strength: string; dose: string; timesPerDay: number }>;
  }>;
}

function PatientHomeContent({ actor }: { actor: CurrentActor }) {
  const [patient, setPatient] = useState<PatientProfile | null>(null);
  const [summary, setSummary] = useState<SummarySnippet | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchProfile = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/patients?limit=1', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.message ?? 'Unable to load your profile');
        return;
      }
      const pat = (data.items?.[0] as PatientProfile | undefined) ?? null;
      setError(null);
      setPatient(pat);
      if (pat) {
        const sumRes = await fetch(`/api/v1/patients/${pat.id}/summary`, { cache: 'no-store' });
        if (sumRes.ok) {
          setSummary((await sumRes.json()) as SummarySnippet);
        }
      }
    } catch {
      setError('Network error loading patient profile');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void fetchProfile();
    });
    return () => {
      active = false;
    };
  }, [fetchProfile]);

  return (
    <div className="space-y-6">
      <div className="rounded-md border border-border bg-surface p-6">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h1 className="flex items-center gap-2 font-serif text-xl font-bold text-primary-dark">
            <Icon name="user" size={20} />
            <span>Welcome, {actor.fullName}</span>
          </h1>
          <StatusBadge tone="ok" label="Active Patient" />
        </div>
        {loading && <p className="text-sm text-muted">Loading your patient record...</p>}
        {error && (
          <div className="rounded-md border border-status-urgent/30 bg-status-urgent-bg p-3 text-sm text-status-urgent">
            {error}
          </div>
        )}
        {!loading && !error && !patient && (
          <p className="text-sm text-muted">No patient profile linked yet. Contact your village health worker.</p>
        )}
        {!loading && !error && patient && (
          <p className="text-sm text-muted">
            Blood Group: {patient.bloodGroup ?? 'unknown'} · QR Status:{' '}
            {patient.hasQr ? 'Active revocable QR issued' : 'Not generated yet'}
          </p>
        )}
      </div>

      {!loading && summary && (summary.encounters.length > 0 || summary.prescriptions.length > 0) && (
        <div className="rounded-lg border border-border bg-surface p-5 space-y-4">
          <h2 className="text-lg font-semibold text-ink">Latest Doctor Visit & Medicines</h2>
          {summary.encounters[0] && (
            <div className="rounded-md border border-border bg-canvas p-3">
              <p className="font-medium text-ink">Diagnosis: {summary.encounters[0].diagnosis}</p>
              <p className="text-sm text-muted">
                Recorded {new Date(summary.encounters[0].createdAt).toLocaleDateString()}
                {summary.encounters[0].followUpOn
                  ? ` · Next follow-up: ${summary.encounters[0].followUpOn}`
                  : ''}
              </p>
            </div>
          )}
          {summary.prescriptions[0] && (
            <div className="rounded-md border border-border bg-canvas p-3">
              <p className="mb-1 text-sm font-medium text-ink">Active Prescription:</p>
              <ul className="list-disc pl-5 text-sm text-ink">
                {summary.prescriptions[0].items.map((item) => (
                  <li key={item.id}>
                    {item.genericName} {item.strength} — {item.dose} ({item.timesPerDay}x/day)
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Link
          href="/patient/medicines"
          className="rounded-lg border border-border bg-surface p-5 hover:border-primary"
        >
          <h2 className="text-lg font-medium text-ink">Medicine Reminders</h2>
          <p className="mt-1 text-sm text-muted">
            Track daily doses prescribed by your doctor.
          </p>
        </Link>
        <Link
          href="/patient/vitals"
          className="rounded-lg border border-border bg-surface p-5 hover:border-primary"
        >
          <h2 className="text-lg font-medium text-ink">Add Reading (BP / Sugar)</h2>
          <p className="mt-1 text-sm text-muted">
            Log readings anytime — urgent readings appear in the doctor portal within {LIVE_POLLING_INTERVAL_SECONDS} seconds.
          </p>
        </Link>
        <Link
          href="/patient/checkin"
          className="rounded-lg border border-border bg-surface p-5 hover:border-primary"
        >
          <h2 className="text-lg font-medium text-ink">Weekly Check-in</h2>
          <p className="mt-1 text-sm text-muted">
            Answer short 7-day questions on medicines, side effects, and symptoms.
          </p>
        </Link>
        <Link
          href="/patient/appointments"
          className="rounded-lg border border-border bg-surface p-5 hover:border-primary"
        >
          <h2 className="text-lg font-medium text-ink">Visits & Referrals</h2>
          <p className="mt-1 text-sm text-muted">
            Book 15-day doctor visit slots and track specialist referrals.
          </p>
        </Link>
        <Link
          href="/patient/qr"
          className="rounded-lg border border-border bg-surface p-5 hover:border-primary"
        >
          <h2 className="text-lg font-medium text-ink">My Health QR</h2>
          <p className="mt-1 text-sm text-muted">
            Show or rotate your revocable QR code for quick doctor lookup.
          </p>
        </Link>
        <Link
          href="/patient/records"
          className="rounded-lg border border-border bg-surface p-5 hover:border-primary"
        >
          <h2 className="text-lg font-medium text-ink">Upload Old Records</h2>
          <p className="mt-1 text-sm text-muted">
            Upload photos or PDFs of prescriptions and lab reports.
          </p>
        </Link>
        <Link
          href="/patient/timeline"
          className="rounded-lg border border-border bg-surface p-5 hover:border-primary"
        >
          <h2 className="text-lg font-medium text-ink">Health Timeline</h2>
          <p className="mt-1 text-sm text-muted">
            View verified conditions, allergies, doctor visits, and prescriptions.
          </p>
        </Link>
        <Link
          href="/patient/privacy"
          className="rounded-lg border border-border bg-surface p-5 hover:border-primary"
        >
          <h2 className="font-serif text-lg font-medium text-ink">Privacy & Consent</h2>
          <p className="mt-1 text-sm text-muted">
            Manage or revoke consent for record uploads, machine reading (reviewed by clinician), and sharing.
          </p>
        </Link>
      </div>
    </div>
  );
}

export default function PatientPortalPage() {
  return (
    <PortalShell expectedRole="patient" title="Patient Home">
      {(actor) => <PatientHomeContent actor={actor} />}
    </PortalShell>
  );
}
