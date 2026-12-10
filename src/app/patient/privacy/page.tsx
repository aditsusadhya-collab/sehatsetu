'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { PortalShell } from '@/components/PortalShell';
import { StatusBadge } from '@/components/StatusBadge';
import type { ConsentPurpose } from '@/types/database';

interface ConsentItem {
  purpose: ConsentPurpose;
  granted: boolean;
  grantedAt: string | null;
  revokedAt: string | null;
}

const CONSENT_DESCRIPTIONS: Record<ConsentPurpose, { title: string; desc: string }> = {
  record_upload: {
    title: 'Store Medical Records',
    desc: 'Allows uploading prescriptions and lab reports into your private record.',
  },
  ai_ocr: {
    title: 'Machine Text Extraction (OCR, reviewed by clinician)',
    desc: 'Allows machine extraction of uploaded files to draft unverified text for clinician review.',
  },
  ai_checkin_summary: {
    title: 'Weekly Check-in Summaries',
    desc: 'Allows machine-generated summarizing (reviewed by clinician) of your 7-day check-in answers.',
  },
  care_sharing: {
    title: 'Care Team Sharing',
    desc: 'Allows your assigned village health worker and visiting doctor to review your history.',
  },
};

function PatientPrivacyContent() {
  const [items, setItems] = useState<ConsentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyPurpose, setBusyPurpose] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const fetchConsents = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/consents', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.message ?? 'Unable to load consents');
        return;
      }
      setError(null);
      setItems((json.items ?? []) as ConsentItem[]);
    } catch {
      setError('Network error loading privacy settings');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void fetchConsents();
    });
    return () => {
      active = false;
    };
  }, [fetchConsents]);

  function loadConsents() {
    setLoading(true);
    setError(null);
    void fetchConsents();
  }

  async function toggleConsent(purpose: ConsentPurpose, currentlyGranted: boolean) {
    setBusyPurpose(purpose);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch('/api/v1/consents', {
        method: currentlyGranted ? 'DELETE' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ purpose }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.message ?? 'Unable to update consent');
        return;
      }
      setMessage(
        currentlyGranted
          ? `Revoked consent for ${purpose}.`
          : `Granted consent for ${purpose}.`
      );
      await loadConsents();
    } catch {
      setError('Network error updating consent');
    } finally {
      setBusyPurpose(null);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="rounded-lg border border-border bg-surface p-6">
        <h1 className="text-xl font-semibold text-ink">Privacy & Consents</h1>
        <p className="mt-1 text-sm text-muted">
          You control how your records are stored and processed. Revoking consent takes effect immediately.
        </p>
      </div>

      {error && (
        <div className="rounded-md border border-status-urgent/30 bg-status-urgent-bg p-4 text-sm text-status-urgent">
          {error}
        </div>
      )}
      {message && (
        <div className="rounded-md border border-status-ok/30 bg-status-ok-bg p-4 text-sm text-status-ok">
          {message}
        </div>
      )}

      {loading ? (
        <div className="rounded-lg border border-border bg-surface p-6 text-sm text-muted">
          Loading consents...
        </div>
      ) : (
        items.map((item) => {
          const info = CONSENT_DESCRIPTIONS[item.purpose];
          return (
            <div key={item.purpose} className="rounded-lg border border-border bg-surface p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-medium text-ink">{info.title}</h2>
                  <p className="text-sm text-muted">{info.desc}</p>
                </div>
                <StatusBadge
                  tone={item.granted ? 'ok' : 'warn'}
                  label={item.granted ? 'Granted' : 'Revoked / Off'}
                />
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-muted">
                  {item.granted && item.grantedAt
                    ? `Granted: ${new Date(item.grantedAt).toLocaleString()}`
                    : item.revokedAt
                    ? `Revoked: ${new Date(item.revokedAt).toLocaleString()}`
                    : 'Not granted yet'}
                </span>
                <button
                  type="button"
                  disabled={busyPurpose === item.purpose}
                  onClick={() => toggleConsent(item.purpose, item.granted)}
                  className={`min-h-11 rounded-md px-4 text-sm font-medium ${
                    item.granted
                      ? 'border border-status-urgent/40 bg-status-urgent-bg text-status-urgent'
                      : 'bg-primary text-white'
                  } disabled:opacity-60`}
                >
                  {busyPurpose === item.purpose
                    ? 'Saving...'
                    : item.granted
                    ? 'Revoke Consent'
                    : 'Grant Consent'}
                </button>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}

export default function PatientPrivacyPage() {
  return (
    <PortalShell expectedRole="patient" title="Privacy">
      {() => <PatientPrivacyContent />}
    </PortalShell>
  );
}
