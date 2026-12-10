'use client';

import React, { useEffect, useState } from 'react';
import { BRAND } from '@/lib/brand';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { StatusBadge } from '@/components/StatusBadge';

interface MfaGateProps {
  role: 'admin' | 'doctor';
  onVerified: () => void;
}

function toSafeQrDataUri(rawQr: string): string | null {
  const trimmed = rawQr.trim();
  if (trimmed.startsWith('data:image/svg+xml') || trimmed.startsWith('data:image/png')) {
    return trimmed;
  }
  if (trimmed.startsWith('<svg')) {
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(trimmed)}`;
  }
  return null;
}

export function MfaGate({ role, onVerified }: MfaGateProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [qrSvg, setQrSvg] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadMfaState() {
      setLoading(true);
      setError(null);
      try {
        const supabase = createBrowserSupabaseClient();
        const { data: factorsData, error: factorsError } = await supabase.auth.mfa.listFactors();
        if (factorsError) throw factorsError;

        const verifiedTotp = factorsData.totp.find((f) => f.status === 'verified');
        if (verifiedTotp) {
          if (active) {
            setFactorId(verifiedTotp.id);
          }
        } else {
          const { data: enrolled, error: enrollError } = await supabase.auth.mfa.enroll({
            factorType: 'totp',
            friendlyName: `${BRAND.en} ${role}`,
          });
          if (enrollError) throw enrollError;
          if (active) {
            setFactorId(enrolled.id);
            setQrSvg(enrolled.totp.qr_code);
            setSecret(enrolled.totp.secret);
          }
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to initialize MFA');
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadMfaState();
    return () => {
      active = false;
    };
  }, [role]);

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    if (!factorId) return;
    setSubmitting(true);
    setError(null);

    try {
      const supabase = createBrowserSupabaseClient();
      const { data: challengeData, error: challengeError } = await supabase.auth.mfa.challenge({
        factorId,
      });
      if (challengeError) throw challengeError;

      const { error: verifyError } = await supabase.auth.mfa.verify({
        factorId,
        challengeId: challengeData.id,
        code: code.trim(),
      });
      if (verifyError) throw verifyError;

      onVerified();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid verification code');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-md rounded-lg border border-border bg-surface p-6">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-ink">Two-Factor Verification Required</h2>
        <StatusBadge tone="warn" label="MFA Required" />
      </div>
      <p className="mb-4 text-sm text-muted">
        {role === 'admin' ? 'Administrator' : 'Doctor'} accounts require TOTP multi-factor verification before accessing the portal.
      </p>

      {loading && <p className="text-sm text-muted">Checking MFA setup...</p>}

      {error && (
        <div className="mb-4 rounded-md border border-status-urgent/30 bg-status-urgent-bg p-3 text-sm text-status-urgent">
          {error}
        </div>
      )}

      {!loading && factorId && (
        <form onSubmit={handleVerify} className="space-y-4">
          {qrSvg && toSafeQrDataUri(qrSvg) && (
            <div className="space-y-2 rounded-md border border-border bg-canvas p-4 text-center">
              <p className="text-sm text-ink">Scan this QR code in your authenticator app:</p>
              <div className="mx-auto flex justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={toSafeQrDataUri(qrSvg)!}
                  alt="TOTP authenticator setup QR code"
                  width={180}
                  height={180}
                  className="h-44 w-44 rounded border border-border bg-white p-1"
                />
              </div>
              {secret && (
                <p className="break-all text-xs text-muted">
                  Manual key: <span className="font-mono text-ink">{secret}</span>
                </p>
              )}
            </div>
          )}

          <div>
            <label htmlFor="mfa-code" className="mb-1 block text-sm font-medium text-ink">
              6-digit authenticator code
            </label>
            <input
              id="mfa-code"
              type="text"
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="123456"
              className="min-h-11 w-full rounded-md border border-border bg-surface px-3 py-2 text-base text-ink focus:border-primary focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="min-h-11 w-full rounded bg-primary px-4 py-2 text-base font-medium text-white hover:bg-primary-dark disabled:opacity-60"
          >
            {submitting ? 'Verifying...' : 'Verify MFA Code'}
          </button>
        </form>
      )}
    </div>
  );
}
