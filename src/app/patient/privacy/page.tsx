'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { PortalShell } from '@/components/PortalShell';
import { StatusBadge } from '@/components/StatusBadge';
import { getPatientCopy, patientEn } from '@/lib/i18n';
import type { AiProviderDisclosure } from '@/lib/ai/provider-info';
import type { ConsentPurpose, Language } from '@/types/database';

interface ConsentItem {
  purpose: ConsentPurpose;
  granted: boolean;
  grantedAt: string | null;
  revokedAt: string | null;
}

function PatientPrivacyContent({ language }: { language: Language }) {
  const t = getPatientCopy(language).privacy;
  const [items, setItems] = useState<ConsentItem[]>([]);
  const [aiNotice, setAiNotice] = useState<AiProviderDisclosure | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyPurpose, setBusyPurpose] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const fetchConsents = useCallback(async () => {
    const errCopy = getPatientCopy(language).privacy;
    try {
      const res = await fetch('/api/v1/consents', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.message ?? errCopy.unableToLoad);
        return;
      }
      setError(null);
      setItems((json.items ?? []) as ConsentItem[]);
      setAiNotice((json.aiProcessingNotice as AiProviderDisclosure | undefined) ?? null);
    } catch {
      setError(errCopy.networkErrorLoad);
    } finally {
      setLoading(false);
    }
  }, [language]);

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
        setError(json?.message ?? t.unableToUpdate);
        return;
      }
      const purposeTitle = t.purposes[purpose].title;
      setMessage(
        (currentlyGranted ? t.revokedTemplate : t.grantedTemplate).replace('{purpose}', purposeTitle)
      );
      await loadConsents();
    } catch {
      setError(t.networkErrorUpdate);
    } finally {
      setBusyPurpose(null);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="rounded-lg border border-border bg-surface p-6">
        <h1 className="text-xl font-semibold text-ink">{t.title}</h1>
        <p className="mt-1 text-sm text-muted">{t.subtitle}</p>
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
          {t.loadingConsents}
        </div>
      ) : (
        items.map((item) => {
          const info = t.purposes[item.purpose];
          return (
            <div key={item.purpose} className="rounded-lg border border-border bg-surface p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-medium text-ink">{info.title}</h2>
                  <p className="text-sm text-muted">
                    {info.desc}
                    {(item.purpose === 'ai_ocr' || item.purpose === 'ai_checkin_summary') &&
                      aiNotice &&
                      ` (${language === 'hi' ? aiNotice.summaryHi : aiNotice.summaryEn})`}
                  </p>
                </div>
                <StatusBadge
                  tone={item.granted ? 'ok' : 'warn'}
                  label={item.granted ? t.grantedBadge : t.revokedBadge}
                />
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-muted">
                  {item.granted && item.grantedAt
                    ? `${t.grantedPrefix} ${new Date(item.grantedAt).toLocaleString(language === 'hi' ? 'hi-IN' : 'en-IN')}`
                    : item.revokedAt
                    ? `${t.revokedPrefix} ${new Date(item.revokedAt).toLocaleString(language === 'hi' ? 'hi-IN' : 'en-IN')}`
                    : t.notGrantedYet}
                </span>
                <button
                  type="button"
                  disabled={busyPurpose === item.purpose}
                  onClick={() => toggleConsent(item.purpose, item.granted)}
                  className={`min-h-11 rounded-md px-4 py-2 text-sm font-medium ${
                    item.granted
                      ? 'border border-status-urgent/40 bg-status-urgent-bg text-status-urgent'
                      : 'bg-primary text-white'
                  } disabled:opacity-60`}
                >
                  {busyPurpose === item.purpose
                    ? t.saving
                    : item.granted
                    ? t.revokeConsent
                    : t.grantConsent}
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
    <PortalShell
      expectedRole="patient"
      title={patientEn.shell.titles.privacy}
      titleHi={getPatientCopy('hi').shell.titles.privacy}
    >
      {(actor) => <PatientPrivacyContent language={actor.language} />}
    </PortalShell>
  );
}
