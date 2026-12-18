'use client';

import React, { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { PortalShell } from '@/components/PortalShell';
import { StatusBadge } from '@/components/StatusBadge';
import { getPatientCopy, patientEn } from '@/lib/i18n';
import type { Language } from '@/types/database';

function PatientQrContent({ language }: { language: Language }) {
  const t = getPatientCopy(language).qr;
  const [patientId, setPatientId] = useState<string | null>(null);
  const [hasQr, setHasQr] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [issuing, setIssuing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const fetchPatient = useCallback(async () => {
    const errCopy = getPatientCopy(language).qr;
    try {
      const res = await fetch('/api/v1/patients?limit=1', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.message ?? errCopy.unableToLoad);
        return;
      }
      const p = json.items?.[0];
      if (!p) {
        setError(errCopy.noProfile);
        return;
      }
      setError(null);
      setPatientId(p.id);
      setHasQr(Boolean(p.hasQr));
    } catch {
      setError(errCopy.networkErrorLoad);
    } finally {
      setLoading(false);
    }
  }, [language]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void fetchPatient();
    });
    return () => {
      active = false;
    };
  }, [fetchPatient]);

  async function issueOrRotateQr() {
    if (!patientId) return;
    const wasIssued = hasQr;
    setIssuing(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/v1/patients/${patientId}/qr`, { method: 'POST' });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.message ?? t.unableToGenerate);
        return;
      }
      const rawToken = json.token as string;
      const dataUrl = await QRCode.toDataURL(rawToken, {
        width: 240,
        margin: 2,
        color: { dark: '#26231B', light: '#FFFFFF' },
      });
      setToken(rawToken);
      setQrDataUrl(dataUrl);
      setHasQr(true);
      if (wasIssued) {
        setNotice(t.rotatedNotice);
      }
    } catch {
      setError(t.unableToGenerateImage);
    } finally {
      setIssuing(false);
    }
  }

  return (
    <div className="mx-auto max-w-lg rounded-lg border border-border bg-surface p-6">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold text-ink">{t.title}</h1>
        <StatusBadge
          tone={hasQr ? 'ok' : 'warn'}
          label={hasQr ? t.issuedBadge : t.notIssuedBadge}
        />
      </div>
      <p className="mb-4 text-sm text-muted">{t.subtitle}</p>

      {loading && <p className="text-sm text-muted">{t.loading}</p>}
      {error && (
        <div className="mb-4 rounded-md border border-status-urgent/30 bg-status-urgent-bg p-3 text-sm text-status-urgent">
          {error}
        </div>
      )}
      {notice && (
        <div className="mb-4 rounded-md border border-status-ok/30 bg-status-ok-bg p-3 text-sm text-status-ok">
          {notice}
        </div>
      )}

      {!loading && qrDataUrl && (
        <div className="mb-4 flex flex-col items-center rounded-md border border-border bg-canvas p-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qrDataUrl} alt={t.qrImageAlt} className="h-60 w-60" />
          {token && (
            <p className="mt-2 break-all text-center font-mono text-xs text-muted">{token}</p>
          )}
        </div>
      )}

      {!loading && !qrDataUrl && hasQr && (
        <div className="mb-4 rounded-md border border-border bg-canvas p-4 text-sm text-muted">
          {t.activeTokenHint}
        </div>
      )}

      <button
        type="button"
        disabled={loading || issuing || !patientId}
        onClick={issueOrRotateQr}
        className="min-h-11 w-full rounded bg-primary px-4 py-2 text-base font-medium text-white hover:bg-primary-dark disabled:opacity-60"
      >
        {issuing ? t.generating : hasQr ? t.rotateButton : t.generateButton}
      </button>
    </div>
  );
}

export default function PatientQrPage() {
  return (
    <PortalShell
      expectedRole="patient"
      title={patientEn.shell.titles.qr}
      titleHi={getPatientCopy('hi').shell.titles.qr}
    >
      {(actor) => <PatientQrContent language={actor.language} />}
    </PortalShell>
  );
}
