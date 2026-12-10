'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Icon } from '@/components/Icon';
import { StatusBadge } from '@/components/StatusBadge';

export interface TimelineEntry {
  id: string;
  kind: 'condition' | 'allergy' | 'document' | 'encounter' | 'vital' | 'prescription';
  title: string;
  subtitle: string;
  status: string;
  verified: boolean;
  occurredAt: string;
  documentId?: string;
  extractionId?: string;
}

interface DocumentDetail {
  id: string;
  fileName: string | null;
  mime: string;
  status: string;
  signedViewUrl: string | null;
  extraction: {
    id: string;
    rawText: string;
    structured: {
      overallConfidence?: number;
      medicines?: Array<{ name: string; dose?: string | null; frequency?: string | null; confidence?: number }>;
      diagnoses?: Array<{ name: string; code?: string | null; confidence?: number }>;
      allergies?: Array<{ substance: string; severity?: string; confidence?: number }>;
      readings?: Array<{ label: string; value: string; unit?: string | null; confidence?: number }>;
      unreadableSections?: string[];
    };
    confidence: number | null;
    reviewStatus: 'unverified' | 'verified' | 'rejected';
  } | null;
}

interface PatientSummary {
  id: string;
  fullName: string | null;
  phone: string | null;
  dob: string | null;
  sex: string | null;
  bloodGroup: string | null;
  emergencyContact: string | null;
  village?: { name: string; district: string; state: string } | null;
}

export function PatientTimelineView({
  patientId,
  canReview,
}: {
  patientId: string;
  canReview: boolean;
}) {
  const [patient, setPatient] = useState<PatientSummary | null>(null);
  const [items, setItems] = useState<TimelineEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedDoc, setSelectedDoc] = useState<DocumentDetail | null>(null);
  const [docLoading, setDocLoading] = useState(false);
  const [reviewMsg, setReviewMsg] = useState<string | null>(null);
  const [reviewBusy, setReviewBusy] = useState(false);

  const fetchTimeline = useCallback(async () => {
    try {
      const [pRes, tRes] = await Promise.all([
        fetch(`/api/v1/patients/${patientId}`, { cache: 'no-store' }),
        fetch(`/api/v1/patients/${patientId}/timeline?limit=50`, { cache: 'no-store' }),
      ]);
      const [pJson, tJson] = await Promise.all([pRes.json(), tRes.json()]);
      if (!pRes.ok || !tRes.ok) {
        setError(tJson?.message ?? pJson?.message ?? 'Unable to load patient timeline');
        return;
      }
      setError(null);
      setPatient(pJson);
      setItems((tJson.items ?? []) as TimelineEntry[]);
    } catch {
      setError('Network error loading patient timeline');
    } finally {
      setLoading(false);
    }
  }, [patientId]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void fetchTimeline();
    });
    return () => {
      active = false;
    };
  }, [fetchTimeline]);

  function refreshTimeline() {
    setLoading(true);
    setError(null);
    void fetchTimeline();
  }

  async function openDocument(documentId: string) {
    setDocLoading(true);
    setReviewMsg(null);
    try {
      const res = await fetch(`/api/v1/documents/${documentId}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.message ?? 'Unable to open document');
        return;
      }
      setSelectedDoc(json as DocumentDetail);
    } catch {
      setError('Network error opening document');
    } finally {
      setDocLoading(false);
    }
  }

  async function submitQuickReview(decision: 'verified' | 'rejected') {
    if (!selectedDoc?.extraction) return;
    setReviewBusy(true);
    setReviewMsg(null);
    try {
      const diagnoses = selectedDoc.extraction.structured.diagnoses ?? [];
      const allergies = selectedDoc.extraction.structured.allergies ?? [];
      const res = await fetch(`/api/v1/extractions/${selectedDoc.extraction.id}/review`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: JSON.stringify({
          decision,
          conditions:
            decision === 'verified'
              ? diagnoses.map((d) => ({ name: d.name, code: d.code ?? undefined, status: 'active' }))
              : [],
          allergies:
            decision === 'verified'
              ? allergies.map((a) => ({
                  substance: a.substance,
                  severity: (a.severity as 'mild' | 'moderate' | 'severe') ?? 'moderate',
                }))
              : [],
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.message ?? 'Unable to submit review');
        return;
      }
      setReviewMsg(`Extraction marked ${data.reviewStatus}.`);
      await openDocument(selectedDoc.id);
      await fetchTimeline();
    } catch {
      setError('Network error submitting review');
    } finally {
      setReviewBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="rounded-lg border border-border bg-surface p-6 text-base text-muted">
        Loading patient timeline...
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-status-urgent/30 bg-status-urgent-bg p-6">
        <p className="mb-3 text-base text-status-urgent">{error}</p>
        <button
          type="button"
          onClick={refreshTimeline}
          className="min-h-11 rounded bg-primary px-4 text-sm text-white hover:bg-primary-dark"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {patient && (
        <div className="rounded-lg border border-border bg-surface p-5">
          <h1 className="text-xl font-semibold text-ink">{patient.fullName ?? 'Patient Record'}</h1>
          <p className="mt-1 text-sm text-muted">
            {patient.village ? `${patient.village.name}, ${patient.village.district}` : 'Village assigned'} ·{' '}
            {patient.sex ?? 'Sex N/A'} · DOB: {patient.dob ?? 'N/A'} · Blood Group:{' '}
            {patient.bloodGroup ?? 'unknown'}
          </p>
        </div>
      )}

      {selectedDoc && (
        <div className="rounded-lg border border-primary/30 bg-surface p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-ink">
              {selectedDoc.fileName ?? 'Medical Document'}
            </h2>
            <button
              type="button"
              onClick={() => setSelectedDoc(null)}
              className="min-h-11 rounded-md border border-border px-3 text-sm text-ink"
            >
              Close
            </button>
          </div>

          {reviewMsg && (
            <div className="mb-3 rounded-md border border-status-ok/30 bg-status-ok-bg p-3 text-sm text-status-ok">
              {reviewMsg}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-md border border-border bg-canvas p-4">
              <p className="mb-2 text-sm font-medium text-ink">Original File</p>
              {selectedDoc.signedViewUrl ? (
                selectedDoc.mime === 'application/pdf' ? (
                  <a
                    href={selectedDoc.signedViewUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-11 items-center rounded-md bg-primary px-4 text-sm text-white"
                  >
                    Open PDF (Short-Expiry Link)
                  </a>
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={selectedDoc.signedViewUrl}
                    alt={selectedDoc.fileName ?? 'Uploaded medical record'}
                    className="max-h-80 w-full rounded border border-border object-contain bg-white"
                  />
                )
              ) : (
                <p className="text-sm text-muted">No file preview available yet.</p>
              )}
            </div>

            <div className="space-y-3 rounded-md border border-border bg-canvas p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-medium text-ink">OCR Extraction</span>
                {selectedDoc.extraction ? (
                  <StatusBadge
                    tone={
                      selectedDoc.extraction.reviewStatus === 'verified'
                        ? 'ok'
                        : selectedDoc.extraction.reviewStatus === 'rejected'
                        ? 'urgent'
                        : 'warn'
                    }
                    label={
                      selectedDoc.extraction.reviewStatus === 'verified'
                        ? 'Verified'
                        : selectedDoc.extraction.reviewStatus === 'rejected'
                        ? 'Rejected'
                        : 'Unverified'
                    }
                  />
                ) : (
                  <StatusBadge tone="neutral" label={selectedDoc.status} />
                )}
              </div>

              {selectedDoc.extraction ? (
                <>
                  <p className="text-xs text-muted">
                    Confidence:{' '}
                    {selectedDoc.extraction.confidence !== null
                      ? `${Math.round(selectedDoc.extraction.confidence * 100)}%`
                      : 'N/A'}
                  </p>
                  {selectedDoc.extraction.structured.diagnoses &&
                    selectedDoc.extraction.structured.diagnoses.length > 0 && (
                      <div>
                        <p className="text-xs font-medium text-ink">Diagnoses:</p>
                        <ul className="list-disc pl-5 text-sm text-ink">
                          {selectedDoc.extraction.structured.diagnoses.map((d, i) => (
                            <li key={i}>{d.name}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  {selectedDoc.extraction.structured.medicines &&
                    selectedDoc.extraction.structured.medicines.length > 0 && (
                      <div>
                        <p className="text-xs font-medium text-ink">Medicines:</p>
                        <ul className="list-disc pl-5 text-sm text-ink">
                          {selectedDoc.extraction.structured.medicines.map((m, i) => (
                            <li key={i}>
                              {m.name} {m.dose ?? ''} {m.frequency ?? ''}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  <pre className="max-h-40 overflow-auto rounded border border-border bg-surface p-2 text-xs text-ink whitespace-pre-wrap">
                    {selectedDoc.extraction.rawText || 'No text extracted'}
                  </pre>

                  {canReview && selectedDoc.extraction.reviewStatus === 'unverified' && (
                    <div className="flex flex-wrap gap-2 pt-2">
                      <button
                        type="button"
                        disabled={reviewBusy}
                        onClick={() => submitQuickReview('verified')}
                        className="min-h-11 rounded-md bg-primary px-4 text-sm font-medium text-white disabled:opacity-60"
                      >
                        Confirm & Add to Timeline
                      </button>
                      <button
                        type="button"
                        disabled={reviewBusy}
                        onClick={() => submitQuickReview('rejected')}
                        className="min-h-11 rounded-md border border-status-urgent/40 bg-status-urgent-bg px-4 text-sm font-medium text-status-urgent disabled:opacity-60"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <p className="text-sm text-muted">
                  Machine extraction (reviewed by clinician) has not completed yet or OCR consent was not granted.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {docLoading && (
        <div className="rounded-lg border border-border bg-surface p-4 text-sm text-muted">
          Loading document...
        </div>
      )}

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 font-serif text-lg font-semibold text-ink">
            <Icon name="clipboard" size={18} />
            <span>Health Timeline</span>
          </h2>
          <button
            type="button"
            onClick={refreshTimeline}
            className="min-h-11 rounded border border-border-strong bg-surface px-3 text-sm text-ink hover:bg-canvas"
          >
            Refresh
          </button>
        </div>

        {items.length === 0 ? (
          <div className="rounded-lg border border-border bg-surface p-6 text-base text-muted">
            No records on the timeline yet. Upload an old prescription or report to begin.
          </div>
        ) : (
          items.map((entry) => (
            <div
              key={`${entry.kind}-${entry.id}`}
              className="rounded-lg border border-border bg-surface p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <span className="text-xs uppercase tracking-wide text-muted">{entry.kind}</span>
                  <h3 className="text-base font-medium text-ink">{entry.title}</h3>
                  <p className="text-sm text-muted">{entry.subtitle}</p>
                </div>
                <StatusBadge
                  tone={
                    entry.verified
                      ? 'ok'
                      : entry.status === 'rejected'
                      ? 'urgent'
                      : 'warn'
                  }
                  label={
                    entry.verified
                      ? 'Verified'
                      : entry.status === 'rejected'
                      ? 'Rejected'
                      : 'Unverified'
                  }
                />
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                <span>{new Date(entry.occurredAt).toLocaleString()}</span>
                {entry.documentId && (
                  <button
                    type="button"
                    onClick={() => openDocument(entry.documentId!)}
                    className="min-h-11 rounded-md border border-border bg-canvas px-3 text-sm font-medium text-primary"
                  >
                    View File & OCR
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
