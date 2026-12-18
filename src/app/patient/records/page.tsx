'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { PortalShell } from '@/components/PortalShell';
import { StatusBadge } from '@/components/StatusBadge';
import { ALLOWED_DOCUMENT_MIMES, MAX_DOCUMENT_BYTES } from '@/lib/contracts';
import { getPatientCopy, patientEn } from '@/lib/i18n';
import type { AiProviderDisclosure } from '@/lib/ai/provider-info';
import type { Language } from '@/types/database';

interface ConsentState {
  purpose: string;
  granted: boolean;
}

function PatientRecordsUploadContent({ language }: { language: Language }) {
  const t = getPatientCopy(language).records;
  const [patientId, setPatientId] = useState<string | null>(null);
  const [consents, setConsents] = useState<ConsentState[]>([]);
  const [aiNotice, setAiNotice] = useState<AiProviderDisclosure | null>(null);
  const [loading, setLoading] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [granting, setGranting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const fetchState = useCallback(async () => {
    const errCopy = getPatientCopy(language).records;
    try {
      const [pRes, cRes] = await Promise.all([
        fetch('/api/v1/patients?limit=1', { cache: 'no-store' }),
        fetch('/api/v1/consents', { cache: 'no-store' }),
      ]);
      const [pJson, cJson] = await Promise.all([pRes.json(), cRes.json()]);
      if (!pRes.ok || !cRes.ok) {
        setError(pJson?.message ?? cJson?.message ?? errCopy.unableToLoadState);
        return;
      }
      setError(null);
      setPatientId(pJson.items?.[0]?.id ?? null);
      setConsents((cJson.items ?? []) as ConsentState[]);
      setAiNotice((cJson.aiProcessingNotice as AiProviderDisclosure | undefined) ?? null);
    } catch {
      setError(errCopy.networkErrorConsents);
    } finally {
      setLoading(false);
    }
  }, [language]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void fetchState();
    });
    return () => {
      active = false;
    };
  }, [fetchState]);

  function loadState() {
    setLoading(true);
    setError(null);
    void fetchState();
  }

  const hasUploadConsent = consents.some((c) => c.purpose === 'record_upload' && c.granted);
  const hasOcrConsent = consents.some((c) => c.purpose === 'ai_ocr' && c.granted);

  async function grantRequiredConsent(purpose: 'record_upload' | 'ai_ocr') {
    setGranting(true);
    setError(null);
    try {
      const res = await fetch('/api/v1/consents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ purpose }),
      });
      if (!res.ok) {
        const j = await res.json();
        setError(j?.message ?? t.unableToSaveConsent);
        return;
      }
      await loadState();
    } catch {
      setError(t.networkErrorConsent);
    } finally {
      setGranting(false);
    }
  }

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!patientId || !file) return;

    if (!ALLOWED_DOCUMENT_MIMES.includes(file.type as (typeof ALLOWED_DOCUMENT_MIMES)[number])) {
      setError(t.invalidFileType);
      return;
    }
    if (file.size === 0 || file.size > MAX_DOCUMENT_BYTES) {
      setError(t.invalidFileSize);
      return;
    }

    setUploading(true);
    setError(null);
    setSuccess(null);

    try {
      const initRes = await fetch('/api/v1/documents/upload-url', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: JSON.stringify({
          patientId,
          fileName: file.name,
          declaredMime: file.type,
          sizeBytes: file.size,
        }),
      });
      const initJson = await initRes.json();
      if (!initRes.ok) {
        setError(initJson?.message ?? t.unableToStartUpload);
        return;
      }

      const putRes = await fetch(initJson.uploadUrl as string, {
        method: 'PUT',
        headers: { 'Content-Type': file.type },
        body: file,
      });
      if (!putRes.ok) {
        setError(t.storageUploadFailed);
        return;
      }

      const confirmRes = await fetch(`/api/v1/documents/${initJson.documentId}/confirm`, {
        method: 'POST',
        headers: {
          'Idempotency-Key': crypto.randomUUID(),
        },
      });
      const confirmJson = await confirmRes.json();
      if (!confirmRes.ok) {
        setError(confirmJson?.message ?? t.serverVerificationFailed);
        return;
      }

      setFile(null);
      if (confirmJson.ocrFailed) {
        setError(confirmJson.ocrMessage ?? t.ocrFailedFallback);
      } else {
        setSuccess(confirmJson.ocrEnqueued ? t.uploadSuccessOcr : t.uploadSuccessNoOcr);
      }
    } catch {
      setError(t.networkErrorUpload);
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div className="rounded-lg border border-border bg-surface p-6">
        <h1 className="mb-2 text-xl font-semibold text-ink">{t.title}</h1>
        <p className="text-sm text-muted">{t.subtitle}</p>
      </div>

      {loading && (
        <div className="rounded-lg border border-border bg-surface p-6 text-sm text-muted">
          {t.checkingConsents}
        </div>
      )}

      {error && (
        <div className="rounded-md border border-status-urgent/30 bg-status-urgent-bg p-4 text-sm text-status-urgent">
          {error}
        </div>
      )}

      {success && (
        <div className="space-y-3 rounded-md border border-status-ok/30 bg-status-ok-bg p-4 text-sm text-status-ok">
          <p>{success}</p>
          <Link href="/patient/timeline" className="inline-block font-medium underline">
            {t.viewTimelineLink}
          </Link>
        </div>
      )}

      {!loading && (
        <div className="space-y-3 rounded-lg border border-border bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-medium text-ink">{t.uploadConsentTitle}</p>
              <p className="text-xs text-muted">{t.uploadConsentDesc}</p>
            </div>
            {hasUploadConsent ? (
              <StatusBadge tone="ok" label={t.grantedBadge} />
            ) : (
              <button
                type="button"
                disabled={granting}
                onClick={() => grantRequiredConsent('record_upload')}
                className="min-h-11 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white"
              >
                {t.grantUploadConsent}
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
            <div>
              <p className="font-medium text-ink">{t.ocrConsentTitle}</p>
              <p className="text-xs text-muted">
                {t.ocrConsentDesc}
                {aiNotice && ` (${language === 'hi' ? aiNotice.summaryHi : aiNotice.summaryEn})`}
              </p>
            </div>
            {hasOcrConsent ? (
              <StatusBadge tone="ok" label={t.grantedBadge} />
            ) : (
              <button
                type="button"
                disabled={granting}
                onClick={() => grantRequiredConsent('ai_ocr')}
                className="min-h-11 rounded border border-border-strong bg-canvas px-4 py-2 text-sm font-medium text-ink hover:bg-primary-soft"
              >
                {t.grantOcrConsent}
              </button>
            )}
          </div>
        </div>
      )}

      {!loading && hasUploadConsent && (
        <form onSubmit={handleUpload} className="space-y-4 rounded-lg border border-border bg-surface p-6">
          <div>
            <label htmlFor="record-file" className="mb-2 block text-sm font-medium text-ink">
              {t.selectFileLabel}
            </label>
            <input
              id="record-file"
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              required
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="block w-full text-sm text-ink file:mr-3 file:min-h-11 file:rounded-md file:border file:border-border file:bg-canvas file:px-4 file:text-sm file:font-medium file:text-ink"
            />
          </div>

          <button
            type="submit"
            disabled={uploading || !file || !patientId}
            className="min-h-11 w-full rounded bg-primary px-4 py-2 text-base font-medium text-white hover:bg-primary-dark disabled:opacity-60"
          >
            {uploading ? t.uploadingButton : t.uploadButton}
          </button>
        </form>
      )}
    </div>
  );
}

export default function PatientRecordsPage() {
  return (
    <PortalShell
      expectedRole="patient"
      title={patientEn.shell.titles.records}
      titleHi={getPatientCopy('hi').shell.titles.records}
    >
      {(actor) => <PatientRecordsUploadContent language={actor.language} />}
    </PortalShell>
  );
}
