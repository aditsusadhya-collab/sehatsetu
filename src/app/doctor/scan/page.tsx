'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { PortalShell } from '@/components/PortalShell';

function DoctorQrScanContent() {
  const router = useRouter();
  const [token, setToken] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleResolve(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/v1/qr/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: token.trim() }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.message ?? 'Unable to resolve QR token');
        return;
      }
      router.push(`/doctor/patients/${json.patientId}`);
    } catch {
      setError('Network error resolving QR token');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-md rounded-lg border border-border bg-surface p-6">
      <h1 className="mb-2 text-xl font-semibold text-ink">Resolve Patient QR</h1>
      <p className="mb-4 text-sm text-muted">
        Scan or paste the patient&apos;s revocable QR token. Access is restricted to patients in your assigned villages and logged to the audit trail.
      </p>

      {error && (
        <div className="mb-4 rounded-md border border-status-urgent/30 bg-status-urgent-bg p-3 text-sm text-status-urgent">
          {error}
        </div>
      )}

      <form onSubmit={handleResolve} className="space-y-4">
        <div>
          <label htmlFor="qr-token-input" className="mb-1 block text-sm font-medium text-ink">
            QR Token
          </label>
          <input
            id="qr-token-input"
            type="text"
            required
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="ssqr_..."
            className="min-h-11 w-full rounded-md border border-border bg-surface px-3 font-mono text-sm text-ink"
          />
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="min-h-11 w-full rounded-md bg-primary px-4 text-base font-medium text-white disabled:opacity-60"
        >
          {submitting ? 'Resolving...' : 'Open Patient Record'}
        </button>
      </form>
    </div>
  );
}

export default function DoctorScanPage() {
  return (
    <PortalShell expectedRole="doctor" title="QR Scan">
      {() => <DoctorQrScanContent />}
    </PortalShell>
  );
}
