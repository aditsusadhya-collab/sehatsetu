'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { PortalShell } from '@/components/PortalShell';
import { StatusBadge } from '@/components/StatusBadge';

interface PendingExtractionItem {
  extractionId: string;
  documentId: string;
  patientId: string | null;
  patientName: string;
  fileName: string;
  mime: string;
  signedViewUrl: string | null;
  rawText: string;
  confidence: number | null;
  reviewStatus: string;
  structured: {
    diagnoses?: Array<{ name: string; code?: string | null; confidence?: number }>;
    allergies?: Array<{ substance: string; severity?: string; confidence?: number }>;
    medicines?: Array<{ name: string; dose?: string | null; frequency?: string | null; confidence?: number }>;
    readings?: Array<{ label: string; value: string; unit?: string | null; confidence?: number }>;
    unreadableSections?: string[];
  };
  createdAt: string;
}

interface FailedDocumentItem {
  documentId: string;
  patientId: string | null;
  patientName: string;
  fileName: string;
  mime: string;
  signedViewUrl: string | null;
  failureReason: string;
  createdAt: string;
}

function ReviewQueueContent() {
  const [items, setItems] = useState<PendingExtractionItem[]>([]);
  const [failedItems, setFailedItems] = useState<FailedDocumentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const fetchQueue = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/extractions/pending?limit=25', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.message ?? 'Unable to load OCR review queue');
        return;
      }
      setError(null);
      setItems((json.items ?? []) as PendingExtractionItem[]);
      setFailedItems((json.failedDocuments ?? []) as FailedDocumentItem[]);
    } catch {
      setError('Network error loading review queue');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void fetchQueue();
    });
    return () => {
      active = false;
    };
  }, [fetchQueue]);

  async function loadQueue() {
    setLoading(true);
    setError(null);
    await fetchQueue();
  }

  async function handleDecision(item: PendingExtractionItem, decision: 'verified' | 'rejected') {
    setBusyId(item.extractionId);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(`/api/v1/extractions/${item.extractionId}/review`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: JSON.stringify({
          decision,
          conditions:
            decision === 'verified'
              ? (item.structured.diagnoses ?? []).map((d) => ({
                  name: d.name,
                  code: d.code ?? undefined,
                  status: 'active',
                }))
              : [],
          allergies:
            decision === 'verified'
              ? (item.structured.allergies ?? []).map((a) => ({
                  substance: a.substance,
                  severity: (a.severity as 'mild' | 'moderate' | 'severe') ?? 'moderate',
                }))
              : [],
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.message ?? 'Unable to save review');
        return;
      }
      setSuccess(`Extraction for ${item.patientName} marked ${json.reviewStatus}.`);
      await loadQueue();
    } catch {
      setError('Network error submitting review');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface p-5">
        <div>
          <h1 className="text-xl font-semibold text-ink">Review Unverified OCR Extractions</h1>
          <p className="text-sm text-muted">
            Compare extracted text against the original document before promoting any findings to the timeline.
          </p>
        </div>
        <button
          type="button"
          onClick={loadQueue}
          className="min-h-11 rounded-md border border-border bg-surface px-4 text-sm text-ink"
        >
          Refresh
        </button>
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
          Loading unverified records...
        </div>
      ) : items.length === 0 && failedItems.length === 0 ? (
        <div className="rounded-lg border border-border bg-surface p-6 text-base text-muted">
          No unverified OCR extractions waiting in your villages.
        </div>
      ) : (
        <div className="space-y-6">
          {failedItems.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-lg font-semibold text-status-urgent">
                Failed OCR Extractions
              </h2>
              {failedItems.map((fd) => (
                <div
                  key={fd.documentId}
                  className="rounded-lg border border-status-urgent/40 bg-surface p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-base font-medium text-ink">{fd.patientName}</h3>
                      <p className="text-sm text-muted">
                        File: {fd.fileName} ({fd.mime})
                      </p>
                    </div>
                    <StatusBadge tone="urgent" label="Failed" />
                  </div>
                  <div className="rounded-md border border-status-urgent/30 bg-status-urgent-bg p-3 text-sm text-status-urgent">
                    <p className="font-medium">{fd.failureReason}</p>
                    <p className="mt-1">Upload a photo, or try again with a different file.</p>
                  </div>
                  {fd.signedViewUrl && (
                    <a
                      href={fd.signedViewUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-11 items-center rounded-md border border-border bg-canvas px-4 text-sm text-ink"
                    >
                      Open Original File
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}

          {items.map((item) => (
          <div key={item.extractionId} className="rounded-lg border border-border bg-surface p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-medium text-ink">{item.patientName}</h2>
                <p className="text-sm text-muted">
                  File: {item.fileName} · Confidence:{' '}
                  {item.confidence !== null ? `${Math.round(item.confidence * 100)}%` : 'N/A'}
                </p>
              </div>
              <StatusBadge tone="warn" label="Unverified" />
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-md border border-border bg-canvas p-4">
                <p className="mb-2 text-sm font-medium text-ink">Original File</p>
                {item.signedViewUrl ? (
                  item.mime === 'application/pdf' ? (
                    <a
                      href={item.signedViewUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-11 items-center rounded-md bg-primary px-4 text-sm text-white"
                    >
                      Open PDF
                    </a>
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.signedViewUrl}
                      alt={item.fileName}
                      className="max-h-72 w-full rounded border border-border object-contain bg-white"
                    />
                  )
                ) : (
                  <p className="text-sm text-muted">Preview unavailable</p>
                )}
              </div>

              <div className="space-y-2 rounded-md border border-border bg-canvas p-4">
                <p className="text-sm font-medium text-ink">Extracted Fields (Unverified)</p>
                {(item.structured.diagnoses?.length ?? 0) > 0 && (
                  <p className="text-sm text-ink">
                    <strong>Diagnoses:</strong>{' '}
                    {item.structured.diagnoses!.map((d) => d.name).join(', ')}
                  </p>
                )}
                {(item.structured.allergies?.length ?? 0) > 0 && (
                  <p className="text-sm text-status-urgent">
                    <strong>Allergies:</strong>{' '}
                    {item.structured.allergies!.map((a) => a.substance).join(', ')}
                  </p>
                )}
                {(item.structured.medicines?.length ?? 0) > 0 && (
                  <p className="text-sm text-ink">
                    <strong>Medicines:</strong>{' '}
                    {item.structured.medicines!.map((m) => `${m.name} ${m.dose ?? ''}`).join(', ')}
                  </p>
                )}
                {(item.structured.unreadableSections?.length ?? 0) > 0 && (
                  <p className="text-xs text-status-warn">
                    Unreadable: {item.structured.unreadableSections!.join('; ')}
                  </p>
                )}
                <pre className="max-h-36 overflow-auto rounded border border-border bg-surface p-2 text-xs text-ink whitespace-pre-wrap">
                  {item.rawText || 'No raw text'}
                </pre>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busyId === item.extractionId}
                onClick={() => handleDecision(item, 'verified')}
                className="min-h-11 rounded-md bg-primary px-4 text-sm font-medium text-white disabled:opacity-60"
              >
                {busyId === item.extractionId ? 'Saving...' : 'Confirm & Verify'}
              </button>
              <button
                type="button"
                disabled={busyId === item.extractionId}
                onClick={() => handleDecision(item, 'rejected')}
                className="min-h-11 rounded-md border border-status-urgent/40 bg-status-urgent-bg px-4 text-sm font-medium text-status-urgent disabled:opacity-60"
              >
                Reject
              </button>
            </div>
          </div>
        ))
        }
        </div>
      )}
    </div>
  );
}

export default function HealthWorkerReviewPage() {
  return (
    <PortalShell expectedRole="health_worker" title="Review OCR">
      {() => <ReviewQueueContent />}
    </PortalShell>
  );
}
