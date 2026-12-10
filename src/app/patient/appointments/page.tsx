'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { PortalShell } from '@/components/PortalShell';
import { StatusBadge } from '@/components/StatusBadge';

interface SlotOption {
  visitId: string;
  villageName: string;
  date: string;
  slot: string;
  label: string;
}

interface AppointmentItem {
  id: string;
  visitId: string;
  slot: string;
  status: string;
}

interface ReferralItem {
  id: string;
  facility: string;
  speciality: string;
  urgency: string;
  dueBy: string;
  status: string;
  outcomeNote: string | null;
}

function PatientAppointmentsContent() {
  const [slots, setSlots] = useState<SlotOption[]>([]);
  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [referrals, setReferrals] = useState<ReferralItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const fetchAll = useCallback(async () => {
    try {
      const [slotsRes, apptRes, refRes] = await Promise.all([
        fetch('/api/v1/slots', { cache: 'no-store' }),
        fetch('/api/v1/appointments?limit=20', { cache: 'no-store' }),
        fetch('/api/v1/referrals?limit=20', { cache: 'no-store' }),
      ]);
      const [slotsJson, apptJson, refJson] = await Promise.all([
        slotsRes.json(),
        apptRes.json(),
        refRes.json(),
      ]);
      if (!slotsRes.ok || !apptRes.ok || !refRes.ok) {
        setError('Unable to load appointments and referrals');
        return;
      }
      setError(null);
      setSlots((slotsJson.items ?? []) as SlotOption[]);
      setAppointments((apptJson.items ?? []) as AppointmentItem[]);
      setReferrals((refJson.items ?? []) as ReferralItem[]);
    } catch {
      setError('Network error loading visits and referrals');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void fetchAll();
    });
    return () => {
      active = false;
    };
  }, [fetchAll]);

  function loadAll() {
    setLoading(true);
    setError(null);
    void fetchAll();
  }

  async function bookSlot(option: SlotOption) {
    setBusyKey(option.slot);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch('/api/v1/appointments', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: JSON.stringify({ visitId: option.visitId, slot: option.slot }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.message ?? 'Unable to book slot');
        return;
      }
      setSuccess(`Booked appointment for ${option.label}.`);
      await loadAll();
    } catch {
      setError('Network error booking slot');
    } finally {
      setBusyKey(null);
    }
  }

  async function cancelAppointment(id: string) {
    setBusyKey(id);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(`/api/v1/appointments/${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: JSON.stringify({ status: 'cancelled' }),
      });
      if (!res.ok) {
        const json = await res.json();
        setError(json?.message ?? 'Unable to cancel appointment');
        return;
      }
      setSuccess('Appointment cancelled.');
      await loadAll();
    } catch {
      setError('Network error cancelling appointment');
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-border bg-surface p-5">
        <h1 className="text-xl font-semibold text-ink">Appointments & Specialist Referrals</h1>
        <p className="mt-1 text-sm text-muted">
          Book an upcoming 15-day village doctor slot and track specialist referrals.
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

      <section className="space-y-3 rounded-lg border border-border bg-surface p-5">
        <h2 className="text-lg font-semibold text-ink">Book Doctor Visit Slot</h2>
        {loading ? (
          <p className="text-sm text-muted">Loading available slots...</p>
        ) : slots.length === 0 ? (
          <p className="text-sm text-muted">
            No upcoming doctor visit slots published for your village yet.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {slots.slice(0, 8).map((s) => (
              <button
                key={`${s.visitId}-${s.slot}`}
                type="button"
                disabled={busyKey === s.slot}
                onClick={() => bookSlot(s)}
                className="flex min-h-11 items-center justify-between rounded-md border border-border bg-canvas px-3 text-sm text-ink hover:border-primary disabled:opacity-60"
              >
                <span>
                  {s.villageName} · {s.label}
                </span>
                <span className="font-medium text-primary">Book</span>
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-ink">My Appointments</h2>
        {appointments.length === 0 ? (
          <div className="rounded-lg border border-border bg-surface p-4 text-sm text-muted">
            No appointments booked yet.
          </div>
        ) : (
          appointments.map((a) => (
            <div
              key={a.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface p-4"
            >
              <div>
                <p className="font-medium text-ink">{new Date(a.slot).toLocaleString()}</p>
                <StatusBadge
                  tone={a.status === 'completed' ? 'ok' : a.status === 'cancelled' ? 'urgent' : 'neutral'}
                  label={a.status}
                />
              </div>
              {a.status === 'booked' && (
                <button
                  type="button"
                  disabled={busyKey === a.id}
                  onClick={() => cancelAppointment(a.id)}
                  className="min-h-11 rounded-md border border-status-urgent/40 bg-status-urgent-bg px-3 text-sm text-status-urgent"
                >
                  Cancel
                </button>
              )}
            </div>
          ))
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-ink">My Specialist Referrals</h2>
        {referrals.length === 0 ? (
          <div className="rounded-lg border border-border bg-surface p-4 text-sm text-muted">
            No referrals issued.
          </div>
        ) : (
          referrals.map((r) => (
            <div key={r.id} className="rounded-lg border border-border bg-surface p-4 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-medium text-ink">
                  {r.speciality} — {r.facility}
                </h3>
                <StatusBadge
                  tone={r.status === 'closed' ? 'ok' : r.status === 'missed' ? 'urgent' : 'warn'}
                  label={r.status}
                />
              </div>
              <p className="text-sm text-muted">
                Urgency: {r.urgency} · Due by: {r.dueBy}
              </p>
              {r.outcomeNote && (
                <p className="text-sm text-ink">Outcome: {r.outcomeNote}</p>
              )}
            </div>
          ))
        )}
      </section>
    </div>
  );
}

export default function PatientAppointmentsPage() {
  return (
    <PortalShell expectedRole="patient" title="Appointments & Referrals">
      {() => <PatientAppointmentsContent />}
    </PortalShell>
  );
}
