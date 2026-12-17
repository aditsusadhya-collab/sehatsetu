'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { PortalShell } from '@/components/PortalShell';
import { StatusBadge } from '@/components/StatusBadge';
import { ALLOWED_DOCUMENT_MIMES, MAX_DOCUMENT_BYTES } from '@/lib/contracts';

interface ConsentState {
  purpose: string;
  granted: boolean;
}

function PatientRecordsUploadContent() {
  const [patientId, setPatientId] = useState<string | null>(null);
  const [consents, setConsents] = useState<ConsentState[]>([]);
  const [loading, setLoading] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [granting, setGranting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const fetchState = useCallback(async () => {
    try {
      const [pRes, cRes] = await Promise.all([
        fetch('/api/v1/patients?limit=1', { cache: 'no-store' }),
        fetch('/api/v1/consents', { cache: 'no-store' }),
      ]);
      const [pJson, cJson] = await Promise.all([pRes.json(), cRes.json()]);
      if (!pRes.ok || !cRes.ok) {
        setError(pJson?.message ?? cJson?.message ?? 'Unable to load upload state');
        return;
      }
      setError(null);
      setPatientId(pJson.items?.[0]?.id ?? null);
      setConsents((cJson.items ?? []) as ConsentState[]);
    } catch {
      setError('Network error checking consents');
    } finally {
      setLoading(false);
    }
  }, []);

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
        setError(j?.message ?? 'Unable to save consent');
        return;
      }
      await loadState();
    } catch {
      setError('Network error saving consent');
    } finally {
      setGranting(false);
    }
  }

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!patientId || !file) return;

    if (!ALLOWED_DOCUMENT_MIMES.includes(file.type as (typeof ALLOWED_DOCUMENT_MIMES)[number])) {
      setError('Please select a JPEG, PNG, WEBP image, or PDF file.');
      return;
    }
    if (file.size === 0 || file.size > MAX_DOCUMENT_BYTES) {
      setError('File must be under 10 MB.');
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
        setError(initJson?.message ?? 'Unable to start upload');
        return;
      }

      const putRes = await fetch(initJson.uploadUrl as string, {
        method: 'PUT',
        headers: { 'Content-Type': file.type },
        body: file,
      });
      if (!putRes.ok) {
        setError('Storage upload failed. Please try again.');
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
        setError(confirmJson?.message ?? 'Server verification failed');
        return;
      }

      setFile(null);
      if (confirmJson.ocrFailed) {
        setError(
          confirmJson.ocrMessage ??
            'Machine extraction failed for this file. Upload a photo, or try again with a different file.'
        );
      } else {
        setSuccess(
          confirmJson.ocrEnqueued
            ? 'File uploaded and queued for machine extraction (reviewed by clinician). It will stay marked "Unverified" until confirmed.'
            : 'File uploaded and saved to your timeline (machine extraction skipped because OCR consent is off).'
        );
      }
    } catch {
      setError('Network error during upload');
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div className="rounded-lg border border-border bg-surface p-6">
        <h1 className="mb-2 text-xl font-semibold text-ink">Upload Medical Records</h1>
        <p className="text-sm text-muted">
          Upload photos or PDFs of old prescriptions and lab reports (max 10 MB). Extracted entries remain marked &ldquo;Unverified&rdquo; until confirmed by a health worker or doctor.
        </p>
      </div>

      {loading && (
        <div className="rounded-lg border border-border bg-surface p-6 text-sm text-muted">
          Checking consent settings...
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
            View on Timeline
          </Link>
        </div>
      )}

      {!loading && (
        <div className="space-y-3 rounded-lg border border-border bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-medium text-ink">Upload Consent (record_upload)</p>
              <p className="text-xs text-muted">Required to store prescriptions or reports.</p>
            </div>
            {hasUploadConsent ? (
              <StatusBadge tone="ok" label="Granted" />
            ) : (
              <button
                type="button"
                disabled={granting}
                onClick={() => grantRequiredConsent('record_upload')}
                className="min-h-11 rounded-md bg-primary px-4 text-sm font-medium text-white"
              >
                Grant Upload Consent
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
            <div>
              <p className="font-medium text-ink">Machine Reading Consent (ai_ocr)</p>
              <p className="text-xs text-muted">Optional: machine-generated text, reviewed by clinician.</p>
            </div>
            {hasOcrConsent ? (
              <StatusBadge tone="ok" label="Granted" />
            ) : (
              <button
                type="button"
                disabled={granting}
                onClick={() => grantRequiredConsent('ai_ocr')}
                className="min-h-11 rounded border border-border-strong bg-canvas px-4 text-sm font-medium text-ink hover:bg-primary-soft"
              >
                Grant OCR Consent
              </button>
            )}
          </div>
        </div>
      )}

      {!loading && hasUploadConsent && (
        <form onSubmit={handleUpload} className="space-y-4 rounded-lg border border-border bg-surface p-6">
          <div>
            <label htmlFor="record-file" className="mb-2 block text-sm font-medium text-ink">
              Select photo or PDF (JPEG, PNG, WEBP, PDF · max 10 MB)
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
            {uploading ? 'Uploading & verifying...' : 'Upload Record'}
          </button>
        </form>
      )}
    </div>
  );
}

export default function PatientRecordsPage() {
  return (
    <PortalShell expectedRole="patient" title="Upload Records">
      {() => <PatientRecordsUploadContent />}
    </PortalShell>
  );
}
