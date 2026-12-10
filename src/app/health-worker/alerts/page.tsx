'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { PortalShell } from '@/components/PortalShell';
import { AlertsQueueView } from '@/components/AlertsQueueView';

interface PatientOption {
  id: string;
  fullName: string | null;
}

function HealthWorkerAlertsContent() {
  const [patients, setPatients] = useState<PatientOption[]>([]);
  const [patientId, setPatientId] = useState('');
  const [vitalType, setVitalType] = useState<'bp' | 'blood_glucose'>('bp');
  const [systolic, setSystolic] = useState('');
  const [diastolic, setDiastolic] = useState('');
  const [value, setValue] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [vitalMsg, setVitalMsg] = useState<string | null>(null);
  const [vitalErr, setVitalErr] = useState<string | null>(null);

  const fetchPatients = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/patients?limit=50', { cache: 'no-store' });
      const json = await res.json();
      if (res.ok) {
        const items = (json.items ?? []) as PatientOption[];
        setPatients(items);
        if (items.length > 0) setPatientId((prev) => prev || items[0]!.id);
      }
    } catch {
      // ignore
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

  async function submitVital(e: React.FormEvent) {
    e.preventDefault();
    if (!patientId) return;
    setSubmitting(true);
    setVitalMsg(null);
    setVitalErr(null);
    try {
      const res = await fetch('/api/v1/vitals', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: JSON.stringify({
          patientId,
          type: vitalType,
          systolic: vitalType === 'bp' ? Number(systolic) : undefined,
          diastolic: vitalType === 'bp' ? Number(diastolic) : undefined,
          value: vitalType !== 'bp' ? Number(value) : undefined,
          unit: vitalType === 'bp' ? 'mmHg' : 'mg/dL',
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setVitalErr(json?.message ?? 'Unable to save vital');
        return;
      }
      setVitalMsg(
        json.callEmergency
          ? `URGENT ALERT RAISED: ${json.reason}. Call 108 / 112 if needed!`
          : 'Vital reading saved.'
      );
      setSystolic('');
      setDiastolic('');
      setValue('');
    } catch {
      setVitalErr('Network error saving vital');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <form onSubmit={submitVital} className="space-y-4 rounded-lg border border-border bg-surface p-5">
        <h2 className="text-lg font-semibold text-ink">Record Village Patient Vitals</h2>
        {vitalErr && (
          <div className="rounded-md border border-status-urgent/30 bg-status-urgent-bg p-3 text-sm text-status-urgent">
            {vitalErr}
          </div>
        )}
        {vitalMsg && (
          <div className="rounded-md border border-primary/30 bg-primary-soft p-3 text-sm text-ink">
            {vitalMsg}
          </div>
        )}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <select
            value={patientId}
            onChange={(e) => setPatientId(e.target.value)}
            required
            className="min-h-11 rounded-md border border-border bg-surface px-2 text-sm text-ink"
          >
            {patients.map((p) => (
              <option key={p.id} value={p.id}>
                {p.fullName ?? 'Unnamed Patient'}
              </option>
            ))}
          </select>
          <select
            value={vitalType}
            onChange={(e) => setVitalType(e.target.value as 'bp' | 'blood_glucose')}
            className="min-h-11 rounded-md border border-border bg-surface px-2 text-sm text-ink"
          >
            <option value="bp">Blood Pressure</option>
            <option value="blood_glucose">Blood Glucose</option>
          </select>
          {vitalType === 'bp' ? (
            <>
              <input
                type="number"
                required
                placeholder="Systolic"
                value={systolic}
                onChange={(e) => setSystolic(e.target.value)}
                className="min-h-11 rounded-md border border-border bg-surface px-3 text-sm text-ink"
              />
              <input
                type="number"
                required
                placeholder="Diastolic"
                value={diastolic}
                onChange={(e) => setDiastolic(e.target.value)}
                className="min-h-11 rounded-md border border-border bg-surface px-3 text-sm text-ink"
              />
            </>
          ) : (
            <input
              type="number"
              required
              placeholder="mg/dL"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              className="min-h-11 rounded-md border border-border bg-surface px-3 text-sm text-ink"
            />
          )}
        </div>
        <button
          type="submit"
          disabled={submitting || patients.length === 0}
          className="min-h-11 rounded-md bg-primary px-4 text-sm font-medium text-white disabled:opacity-60"
        >
          {submitting ? 'Saving...' : 'Save Vital'}
        </button>
      </form>

      <AlertsQueueView patientBaseHref="/health-worker/patients" />
    </div>
  );
}

export default function HealthWorkerAlertsPage() {
  return (
    <PortalShell expectedRole="health_worker" title="Alerts">
      {() => <HealthWorkerAlertsContent />}
    </PortalShell>
  );
}
