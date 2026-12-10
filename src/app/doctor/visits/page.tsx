'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { PortalShell, type CurrentActor } from '@/components/PortalShell';
import { StatusBadge } from '@/components/StatusBadge';

interface VisitRow {
  id: string;
  villageId: string;
  villageName: string;
  date: string;
  status: string;
}

interface VillageRow {
  id: string;
  name: string;
  district: string;
}

function DoctorVisitsContent({ actor }: { actor: CurrentActor }) {
  const [visits, setVisits] = useState<VisitRow[]>([]);
  const [villages, setVillages] = useState<VillageRow[]>([]);
  const [villageId, setVillageId] = useState(actor.villageIds[0] ?? '');
  const [date, setDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    try {
      const [visRes, vilRes] = await Promise.all([
        fetch('/api/v1/doctor-visits?limit=30', { cache: 'no-store' }),
        fetch('/api/v1/villages?limit=25', { cache: 'no-store' }),
      ]);
      const [visJson, vilJson] = await Promise.all([visRes.json(), vilRes.json()]);
      if (!visRes.ok || !vilRes.ok) {
        setError(visJson?.message ?? 'Unable to load availability');
        return;
      }
      setError(null);
      setVisits((visJson.items ?? []) as VisitRow[]);
      setVillages((vilJson.items ?? []) as VillageRow[]);
    } catch {
      setError('Network error loading schedule');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void fetchData();
    });
    return () => {
      active = false;
    };
  }, [fetchData]);

  async function loadData() {
    setLoading(true);
    setError(null);
    await fetchData();
  }

  const assignedVillages = villages.filter((v) => actor.villageIds.includes(v.id));

  async function handleCreateVisit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch('/api/v1/doctor-visits', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: JSON.stringify({
          villageId: villageId || actor.villageIds[0],
          date,
          status: 'scheduled',
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.message ?? 'Unable to schedule visit');
        return;
      }
      setDate('');
      setSuccess(`Scheduled visit for ${json.date}.`);
      await loadData();
    } catch {
      setError('Network error scheduling visit');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-border bg-surface p-5">
        <h1 className="text-xl font-semibold text-ink">Doctor 15-Day Visit Availability</h1>
        <p className="mt-1 text-sm text-muted">
          Publish your upcoming village visit dates so health workers and patients can book appointments.
        </p>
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

      <form onSubmit={handleCreateVisit} className="space-y-4 rounded-lg border border-border bg-surface p-5">
        <h2 className="text-lg font-medium text-ink">Add Village Visit Date</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="visit-village" className="mb-1 block text-sm font-medium text-ink">
              Village
            </label>
            <select
              id="visit-village"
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
            <label htmlFor="visit-date" className="mb-1 block text-sm font-medium text-ink">
              Visit Date
            </label>
            <input
              id="visit-date"
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={submitting || assignedVillages.length === 0}
          className="min-h-11 rounded-md bg-primary px-5 text-sm font-medium text-white disabled:opacity-60"
        >
          {submitting ? 'Scheduling...' : 'Publish Visit Date'}
        </button>
      </form>

      {loading ? (
        <div className="rounded-lg border border-border bg-surface p-6 text-base text-muted">
          Loading scheduled visits...
        </div>
      ) : visits.length === 0 ? (
        <div className="rounded-lg border border-border bg-surface p-6 text-base text-muted">
          No village visits scheduled yet.
        </div>
      ) : (
        <div className="space-y-3">
          {visits.map((v) => (
            <div
              key={v.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface p-4"
            >
              <div>
                <h3 className="text-base font-medium text-ink">{v.villageName}</h3>
                <p className="text-sm text-muted">Date: {v.date}</p>
              </div>
              <StatusBadge
                tone={v.status === 'completed' ? 'ok' : v.status === 'cancelled' ? 'urgent' : 'neutral'}
                label={v.status}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function DoctorVisitsPage() {
  return (
    <PortalShell expectedRole="doctor" title="Availability">
      {(actor) => <DoctorVisitsContent actor={actor} />}
    </PortalShell>
  );
}
