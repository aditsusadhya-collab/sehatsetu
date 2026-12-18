'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { PortalShell, type CurrentActor } from '@/components/PortalShell';
import { StatusBadge } from '@/components/StatusBadge';

interface PatientRow {
  id: string;
  fullName: string | null;
  dob: string | null;
  sex: string | null;
  hasQr: boolean;
}

function DoctorPatientsContent({ actor }: { actor: CurrentActor }) {
  const [patients, setPatients] = useState<PatientRow[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchPatients = useCallback(async (query = '') => {
    try {
      const res = await fetch(
        `/api/v1/patients?limit=50&search=${encodeURIComponent(query)}`,
        { cache: 'no-store' }
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json?.message ?? 'Unable to load patients');
        return;
      }
      setError(null);
      setPatients((json.items ?? []) as PatientRow[]);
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-surface p-5">
        <div>
          <h1 className="font-serif text-xl font-bold text-primary-dark">
            Doctor Portal — {actor.fullName}
            {actor.displayCode ? ` (${actor.displayCode})` : ''}
          </h1>
          <p className="text-sm text-muted">
            {actor.division ? `${actor.division} · ` : ''}
            Assigned villages: {actor.villageIds.length}. Open a patient by QR or search below.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge tone="ok" label="Verified + MFA" />
          <Link
            href="/doctor/scan"
            className="inline-flex min-h-11 items-center rounded-md bg-primary px-4 text-sm font-medium text-white"
          >
            Scan Patient QR
          </Link>
        </div>
      </div>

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
          placeholder="Search patient by name..."
          className="min-h-11 flex-1 rounded-md border border-border bg-surface px-3 text-base text-ink"
        />
        <button
          type="submit"
          className="min-h-11 rounded-md border border-border bg-surface px-4 text-sm font-medium text-ink"
        >
          Search
        </button>
      </form>

      {error && (
        <div className="rounded-md border border-status-urgent/30 bg-status-urgent-bg p-4 text-sm text-status-urgent">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-lg border border-border bg-surface p-6 text-base text-muted">
          Loading assigned village patients...
        </div>
      ) : patients.length === 0 ? (
        <div className="rounded-lg border border-border bg-surface p-6 text-base text-muted">
          No patients found in your assigned villages.
        </div>
      ) : (
        <div className="space-y-3">
          {patients.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface p-4">
              <div>
                <h2 className="text-lg font-medium text-ink">{p.fullName ?? 'Unnamed Patient'}</h2>
                <p className="text-sm text-muted">
                  DOB: {p.dob ?? 'N/A'} · Sex: {p.sex ?? 'N/A'}
                </p>
              </div>
              <Link
                href={`/doctor/patients/${p.id}`}
                className="inline-flex min-h-11 items-center rounded-md bg-primary px-4 text-sm font-medium text-white"
              >
                Open Summary & Timeline
              </Link>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function DoctorPortalPage() {
  return (
    <PortalShell expectedRole="doctor" title="Doctor Portal">
      {(actor) => <DoctorPatientsContent actor={actor} />}
    </PortalShell>
  );
}
