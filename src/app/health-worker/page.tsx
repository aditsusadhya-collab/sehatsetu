'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import QRCode from 'qrcode';
import { PortalShell, type CurrentActor } from '@/components/PortalShell';
import { StatusBadge } from '@/components/StatusBadge';

interface PatientRow {
  id: string;
  villageId: string;
  fullName: string | null;
  phone: string | null;
  dob: string | null;
  sex: string | null;
  hasQr: boolean;
}

interface VillageRow {
  id: string;
  name: string;
  district: string;
  state: string;
}

function HealthWorkerContent({ actor }: { actor: CurrentActor }) {
  const [patients, setPatients] = useState<PatientRow[]>([]);
  const [villages, setVillages] = useState<VillageRow[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Assisted registration form
  const [showRegister, setShowRegister] = useState(false);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [villageId, setVillageId] = useState(actor.villageIds[0] ?? '');
  const [dob, setDob] = useState('');
  const [sex, setSex] = useState<'female' | 'male' | 'other' | ''>('');
  const [submitting, setSubmitting] = useState(false);

  const [issuedQr, setIssuedQr] = useState<{ name: string; dataUrl: string; token: string } | null>(
    null
  );

  const fetchPatients = useCallback(async (query = '') => {
    try {
      const [pRes, vRes] = await Promise.all([
        fetch(`/api/v1/patients?limit=50&search=${encodeURIComponent(query)}`, { cache: 'no-store' }),
        fetch('/api/v1/villages?limit=25', { cache: 'no-store' }),
      ]);
      const [pJson, vJson] = await Promise.all([pRes.json(), vRes.json()]);
      if (!pRes.ok || !vRes.ok) {
        setError(pJson?.message ?? 'Unable to load village patients');
        return;
      }
      setError(null);
      setPatients((pJson.items ?? []) as PatientRow[]);
      setVillages((vJson.items ?? []) as VillageRow[]);
    } catch {
      setError('Network error loading patients');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void fetchPatients();
    });
    return () => {
      active = false;
    };
  }, [fetchPatients]);

  async function loadPatients(query = '') {
    setLoading(true);
    setError(null);
    await fetchPatients(query);
  }

  const assignedVillages = villages.filter((v) => actor.villageIds.includes(v.id));

  async function handleRegisterPatient(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch('/api/v1/patients', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: JSON.stringify({
          villageId: villageId || actor.villageIds[0],
          fullName,
          phone: phone || undefined,
          dob: dob || undefined,
          sex: sex || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.message ?? 'Unable to register patient');
        return;
      }
      setFullName('');
      setPhone('');
      setDob('');
      setSex('');
      setShowRegister(false);
      setSuccess(`Registered ${json.fullName}.`);
      await loadPatients(search);
    } catch {
      setError('Network error registering patient');
    } finally {
      setSubmitting(false);
    }
  }

  async function issueQrForPatient(p: PatientRow) {
    setError(null);
    try {
      const res = await fetch(`/api/v1/patients/${p.id}/qr`, { method: 'POST' });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.message ?? 'Unable to issue QR');
        return;
      }
      const dataUrl = await QRCode.toDataURL(json.token as string, { width: 220, margin: 2 });
      setIssuedQr({ name: p.fullName ?? 'Patient', dataUrl, token: json.token as string });
      await loadPatients(search);
    } catch {
      setError('Error generating QR code');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface p-5">
        <div>
          <h1 className="text-xl font-semibold text-ink">Village Patients</h1>
          <p className="text-sm text-muted">
            Assigned villages: {actor.villageIds.length}. Register patients and review uploaded records.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/health-worker/review"
            className="inline-flex min-h-11 items-center rounded-md border border-border bg-canvas px-4 text-sm font-medium text-ink"
          >
            Review OCR Queue
          </Link>
          <button
            type="button"
            onClick={() => setShowRegister((v) => !v)}
            className="min-h-11 rounded-md bg-primary px-4 text-sm font-medium text-white"
          >
            {showRegister ? 'Cancel Registration' : 'Assisted Registration'}
          </button>
        </div>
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

      {issuedQr && (
        <div className="rounded-lg border border-primary/30 bg-surface p-5 text-center">
          <h2 className="mb-2 text-lg font-medium text-ink">QR Issued for {issuedQr.name}</h2>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={issuedQr.dataUrl} alt="Issued Patient QR" className="mx-auto h-52 w-52" />
          <p className="mt-2 break-all font-mono text-xs text-muted">{issuedQr.token}</p>
          <button
            type="button"
            onClick={() => setIssuedQr(null)}
            className="mt-3 min-h-11 rounded-md border border-border px-4 text-sm text-ink"
          >
            Done
          </button>
        </div>
      )}

      {showRegister && (
        <form onSubmit={handleRegisterPatient} className="space-y-4 rounded-lg border border-border bg-surface p-5">
          <h2 className="text-lg font-medium text-ink">Assisted Patient Registration</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="hw-p-name" className="mb-1 block text-sm font-medium text-ink">
                Full Name
              </label>
              <input
                id="hw-p-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
              />
            </div>
            <div>
              <label htmlFor="hw-p-phone" className="mb-1 block text-sm font-medium text-ink">
                Phone (optional)
              </label>
              <input
                id="hw-p-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
              />
            </div>
            <div>
              <label htmlFor="hw-p-village" className="mb-1 block text-sm font-medium text-ink">
                Village
              </label>
              <select
                id="hw-p-village"
                required
                value={villageId}
                onChange={(e) => setVillageId(e.target.value)}
                className="min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
              >
                {assignedVillages.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.district})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="hw-p-dob" className="mb-1 block text-sm font-medium text-ink">
                Date of Birth (optional)
              </label>
              <input
                id="hw-p-dob"
                type="date"
                value={dob}
                onChange={(e) => setDob(e.target.value)}
                className="min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
              />
            </div>
            <div>
              <label htmlFor="hw-p-sex" className="mb-1 block text-sm font-medium text-ink">
                Sex (optional)
              </label>
              <select
                id="hw-p-sex"
                value={sex}
                onChange={(e) => setSex(e.target.value as 'female' | 'male' | 'other' | '')}
                className="min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
              >
                <option value="">Select</option>
                <option value="female">Female</option>
                <option value="male">Male</option>
                <option value="other">Other</option>
              </select>
            </div>
          </div>
          <button
            type="submit"
            disabled={submitting || assignedVillages.length === 0}
            className="min-h-11 rounded-md bg-primary px-5 text-sm font-medium text-white disabled:opacity-60"
          >
            {submitting ? 'Saving...' : 'Save Patient'}
          </button>
        </form>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          loadPatients(search);
        }}
        className="flex flex-wrap gap-2"
      >
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search village patients by name..."
          className="min-h-11 flex-1 rounded-md border border-border bg-surface px-3 text-base text-ink"
        />
        <button
          type="submit"
          className="min-h-11 rounded-md border border-border bg-surface px-4 text-sm font-medium text-ink"
        >
          Search
        </button>
      </form>

      {loading ? (
        <div className="rounded-lg border border-border bg-surface p-6 text-base text-muted">
          Loading village patients...
        </div>
      ) : patients.length === 0 ? (
        <div className="rounded-lg border border-border bg-surface p-6 text-base text-muted">
          No patients found in your assigned villages.
        </div>
      ) : (
        <div className="space-y-3">
          {patients.map((p) => (
            <div key={p.id} className="rounded-lg border border-border bg-surface p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-lg font-medium text-ink">{p.fullName ?? 'Unnamed Patient'}</h3>
                  <p className="text-sm text-muted">
                    Phone: {p.phone ?? 'N/A'} · DOB: {p.dob ?? 'N/A'} · Sex: {p.sex ?? 'N/A'}
                  </p>
                </div>
                <StatusBadge tone={p.hasQr ? 'ok' : 'warn'} label={p.hasQr ? 'QR Ready' : 'No QR'} />
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link
                  href={`/health-worker/patients/${p.id}`}
                  className="inline-flex min-h-11 items-center rounded-md bg-primary px-4 text-sm font-medium text-white"
                >
                  Open Timeline
                </Link>
                <button
                  type="button"
                  onClick={() => issueQrForPatient(p)}
                  className="min-h-11 rounded-md border border-border bg-canvas px-4 text-sm font-medium text-ink"
                >
                  {p.hasQr ? 'Rotate QR' : 'Issue QR'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function HealthWorkerPortalPage() {
  return (
    <PortalShell expectedRole="health_worker" title="Health Worker">
      {(actor) => <HealthWorkerContent actor={actor} />}
    </PortalShell>
  );
}
