'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Icon } from '@/components/Icon';
import { PortalShell, type CurrentActor } from '@/components/PortalShell';
import { StatusBadge } from '@/components/StatusBadge';
import { getPatientCopy, patientEn } from '@/lib/i18n';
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
  const t = getPatientCopy(actor.language).home;
  const [patient, setPatient] = useState<PatientProfile | null>(null);
  const [summary, setSummary] = useState<SummarySnippet | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchProfile = useCallback(async () => {
    const errCopy = getPatientCopy(actor.language).home;
    try {
      const res = await fetch('/api/v1/patients?limit=1', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.message ?? errCopy.unableToLoadProfile);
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
      setError(errCopy.networkErrorProfile);
    } finally {
      setLoading(false);
    }
  }, [actor.language]);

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
            <span>
              {t.welcomePrefix} {actor.fullName}
            </span>
          </h1>
          <StatusBadge tone="ok" label={t.activePatient} />
        </div>
        {loading && <p className="text-sm text-muted">{t.loadingRecord}</p>}
        {error && (
          <div className="rounded-md border border-status-urgent/30 bg-status-urgent-bg p-3 text-sm text-status-urgent">
            {error}
          </div>
        )}
        {!loading && !error && !patient && (
          <p className="text-sm text-muted">{t.noProfileLinked}</p>
        )}
        {!loading && !error && patient && (
          <p className="text-sm text-muted">
            {t.bloodGroupLabel} {patient.bloodGroup ?? t.unknown} · {t.qrStatusLabel}{' '}
            {patient.hasQr ? t.qrActive : t.qrNotIssued}
          </p>
        )}
      </div>

      {!loading && summary && (summary.encounters.length > 0 || summary.prescriptions.length > 0) && (
        <div className="rounded-lg border border-border bg-surface p-5 space-y-4">
          <h2 className="text-lg font-semibold text-ink">{t.latestVisitHeading}</h2>
          {summary.encounters[0] && (
            <div className="rounded-md border border-border bg-canvas p-3">
              <p className="font-medium text-ink">
                {t.diagnosisLabel} {summary.encounters[0].diagnosis}
              </p>
              <p className="text-sm text-muted">
                {t.recordedPrefix}{' '}
                {new Date(summary.encounters[0].createdAt).toLocaleDateString(
                  actor.language === 'hi' ? 'hi-IN' : 'en-IN'
                )}
                {summary.encounters[0].followUpOn
                  ? ` · ${t.nextFollowUpPrefix} ${summary.encounters[0].followUpOn}`
                  : ''}
              </p>
            </div>
          )}
          {summary.prescriptions[0] && (
            <div className="rounded-md border border-border bg-canvas p-3">
              <p className="mb-1 text-sm font-medium text-ink">{t.activePrescriptionLabel}</p>
              <ul className="list-disc pl-5 text-sm text-ink">
                {summary.prescriptions[0].items.map((item) => (
                  <li key={item.id}>
                    {item.genericName} {item.strength} — {item.dose} ({item.timesPerDay}
                    {t.timesPerDaySuffix})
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
          <h2 className="text-lg font-medium text-ink">{t.cards.medicinesTitle}</h2>
          <p className="mt-1 text-sm text-muted">{t.cards.medicinesDesc}</p>
        </Link>
        <Link
          href="/patient/vitals"
          className="rounded-lg border border-border bg-surface p-5 hover:border-primary"
        >
          <h2 className="text-lg font-medium text-ink">{t.cards.vitalsTitle}</h2>
          <p className="mt-1 text-sm text-muted">
            {t.cards.vitalsDescTemplate.replace('{seconds}', String(LIVE_POLLING_INTERVAL_SECONDS))}
          </p>
        </Link>
        <Link
          href="/patient/checkin"
          className="rounded-lg border border-border bg-surface p-5 hover:border-primary"
        >
          <h2 className="text-lg font-medium text-ink">{t.cards.checkinTitle}</h2>
          <p className="mt-1 text-sm text-muted">{t.cards.checkinDesc}</p>
        </Link>
        <Link
          href="/patient/appointments"
          className="rounded-lg border border-border bg-surface p-5 hover:border-primary"
        >
          <h2 className="text-lg font-medium text-ink">{t.cards.appointmentsTitle}</h2>
          <p className="mt-1 text-sm text-muted">{t.cards.appointmentsDesc}</p>
        </Link>
        <Link
          href="/patient/qr"
          className="rounded-lg border border-border bg-surface p-5 hover:border-primary"
        >
          <h2 className="text-lg font-medium text-ink">{t.cards.qrTitle}</h2>
          <p className="mt-1 text-sm text-muted">{t.cards.qrDesc}</p>
        </Link>
        <Link
          href="/patient/records"
          className="rounded-lg border border-border bg-surface p-5 hover:border-primary"
        >
          <h2 className="text-lg font-medium text-ink">{t.cards.recordsTitle}</h2>
          <p className="mt-1 text-sm text-muted">{t.cards.recordsDesc}</p>
        </Link>
        <Link
          href="/patient/timeline"
          className="rounded-lg border border-border bg-surface p-5 hover:border-primary"
        >
          <h2 className="text-lg font-medium text-ink">{t.cards.timelineTitle}</h2>
          <p className="mt-1 text-sm text-muted">{t.cards.timelineDesc}</p>
        </Link>
        <Link
          href="/patient/privacy"
          className="rounded-lg border border-border bg-surface p-5 hover:border-primary"
        >
          <h2 className="font-serif text-lg font-medium text-ink">{t.cards.privacyTitle}</h2>
          <p className="mt-1 text-sm text-muted">{t.cards.privacyDesc}</p>
        </Link>
      </div>
    </div>
  );
}

export default function PatientPortalPage() {
  return (
    <PortalShell
      expectedRole="patient"
      title={patientEn.shell.titles.home}
      titleHi={getPatientCopy('hi').shell.titles.home}
    >
      {(actor) => <PatientHomeContent actor={actor} />}
    </PortalShell>
  );
}
