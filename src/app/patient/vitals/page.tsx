'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { PortalShell } from '@/components/PortalShell';
import { StatusBadge } from '@/components/StatusBadge';
import { getOfflineSubmitErrorMessage, isDeviceOffline } from '@/lib/i18n';
import { RECORDED_ONLY_VITAL_NOTE, type VitalType } from '@/lib/clinical/alerts';

interface VitalRow {
  id: string;
  type: string;
  systolic: number | null;
  diastolic: number | null;
  value: number | null;
  unit: string;
  measuredAt: string;
}

function PatientVitalsContent() {
  const [patientId, setPatientId] = useState<string | null>(null);
  const [vitals, setVitals] = useState<VitalRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [vitalType, setVitalType] = useState<VitalType>('bp');
  const [tempUnit, setTempUnit] = useState<'F' | 'C'>('F');
  const [systolic, setSystolic] = useState('');
  const [diastolic, setDiastolic] = useState('');
  const [value, setValue] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [urgentBanner, setUrgentBanner] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    try {
      const pRes = await fetch('/api/v1/patients?limit=1', { cache: 'no-store' });
      const pJson = await pRes.json();
      const pid = pJson.items?.[0]?.id as string | undefined;
      if (!pid) {
        setError('Patient profile not found');
        return;
      }
      setError(null);
      setPatientId(pid);
      const vRes = await fetch(`/api/v1/vitals?patientId=${pid}&limit=20`, { cache: 'no-store' });
      const vJson = await vRes.json();
      if (vRes.ok) {
        setVitals((vJson.items ?? []) as VitalRow[]);
      }
    } catch {
      setError('Network unavailable. If you feel unwell, call 108 or 112 immediately.');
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

  function loadData() {
    setLoading(true);
    setError(null);
    void fetchData();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!patientId) return;
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    setUrgentBanner(null);

    if (isDeviceOffline()) {
      setError(
        getOfflineSubmitErrorMessage(
          'Call 108 or 112 immediately if you have urgent symptoms or high readings.'
        )
      );
      setSubmitting(false);
      return;
    }

    const unit =
      vitalType === 'bp'
        ? 'mmHg'
        : vitalType === 'blood_glucose'
        ? 'mg/dL'
        : vitalType === 'temperature'
        ? tempUnit
        : vitalType === 'spo2'
        ? '%'
        : vitalType === 'heart_rate'
        ? 'bpm'
        : 'kg';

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
          unit,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.message ?? 'Unable to save reading');
        return;
      }
      if (json.callEmergency) {
        setUrgentBanner(
          `${json.emergencyMessage ?? 'Call 108 / 112 now'} — ${json.reason ?? 'Urgent reading detected'}. Your health worker and doctor have been alerted.`
        );
      } else if (json.severity === 'watch') {
        setSuccess(`Watch alert raised: ${json.reason ?? 'Monitoring notice recorded'}.`);
      } else if (json.evaluated === false) {
        setSuccess(`Reading saved (${json.evaluationNote ?? RECORDED_ONLY_VITAL_NOTE}).`);
      } else {
        setSuccess('Reading recorded safely.');
      }
      setSystolic('');
      setDiastolic('');
      setValue('');
      await loadData();
    } catch {
      setError(
        getOfflineSubmitErrorMessage(
          'Call 108 or 112 immediately if you have urgent symptoms or high readings.'
        )
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      {/* Always-visible emergency banner; /emergency helpline numbers work offline */}
      <div className="rounded-lg border border-status-urgent/40 bg-status-urgent-bg p-4">
        <p className="font-semibold text-status-urgent">
          Emergency? Call <a href="tel:108" className="underline">108</a> or{' '}
          <a href="tel:112" className="underline">112</a> now.
        </p>
        <p className="text-xs text-ink">
          Urgent thresholds (demo default, pending clinician review): BP &ge; 180/120 mmHg · Glucose &lt; 70 or &gt; 300 mg/dL · SpO2 &lt; 92% · Temp &ge; 39.5 &deg;C (103.1 &deg;F).
        </p>
      </div>

      {urgentBanner && (
        <div className="rounded-lg border-2 border-status-urgent bg-status-urgent-bg p-5">
          <div className="mb-2 flex items-center gap-2">
            <StatusBadge tone="urgent" label="URGENT ALERT" />
            <span className="text-lg font-semibold text-status-urgent">Call 108 / 112 now</span>
          </div>
          <p className="text-base text-ink">{urgentBanner}</p>
        </div>
      )}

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

      <form onSubmit={handleSubmit} className="space-y-4 rounded-lg border border-border bg-surface p-6">
        <h1 className="text-xl font-semibold text-ink">Add Vital Reading</h1>

        <div>
          <label htmlFor="vital-type" className="mb-1 block text-sm font-medium text-ink">
            Measurement Type
          </label>
          <select
            id="vital-type"
            value={vitalType}
            onChange={(e) => setVitalType(e.target.value as VitalType)}
            className="min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
          >
            <option value="bp">Blood Pressure (mmHg)</option>
            <option value="blood_glucose">Blood Glucose (mg/dL)</option>
            <option value="temperature">Temperature (&deg;F / &deg;C)</option>
            <option value="spo2">Oxygen SpO2 (%)</option>
            <option value="heart_rate">Heart Rate (bpm) — {RECORDED_ONLY_VITAL_NOTE}</option>
            <option value="weight">Weight (kg) — {RECORDED_ONLY_VITAL_NOTE}</option>
          </select>
          {(vitalType === 'heart_rate' || vitalType === 'weight') && (
            <p className="mt-1 text-xs text-muted">{RECORDED_ONLY_VITAL_NOTE}</p>
          )}
        </div>

        {vitalType === 'temperature' && (
          <div>
            <label htmlFor="temp-unit" className="mb-1 block text-sm font-medium text-ink">
              Temperature Unit
            </label>
            <select
              id="temp-unit"
              value={tempUnit}
              onChange={(e) => setTempUnit(e.target.value as 'F' | 'C')}
              className="min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
            >
              <option value="F">Fahrenheit (&deg;F)</option>
              <option value="C">Celsius (&deg;C)</option>
            </select>
          </div>
        )}

        {vitalType === 'bp' ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="bp-sys" className="mb-1 block text-sm font-medium text-ink">
                Systolic (top number)
              </label>
              <input
                id="bp-sys"
                type="number"
                required
                min={40}
                max={320}
                value={systolic}
                onChange={(e) => setSystolic(e.target.value)}
                placeholder="e.g. 120"
                className="min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
              />
            </div>
            <div>
              <label htmlFor="bp-dia" className="mb-1 block text-sm font-medium text-ink">
                Diastolic (bottom number)
              </label>
              <input
                id="bp-dia"
                type="number"
                required
                min={20}
                max={220}
                value={diastolic}
                onChange={(e) => setDiastolic(e.target.value)}
                placeholder="e.g. 80"
                className="min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
              />
            </div>
          </div>
        ) : (
          <div>
            <label htmlFor="vital-val" className="mb-1 block text-sm font-medium text-ink">
              Value
            </label>
            <input
              id="vital-val"
              type="number"
              step="0.1"
              required
              value={value}
              onChange={(e) => setValue(e.target.value)}
              className="min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
            />
          </div>
        )}

        <button
          type="submit"
          disabled={submitting || !patientId}
          className="min-h-11 w-full rounded-md bg-primary px-4 text-base font-medium text-white disabled:opacity-60"
        >
          {submitting ? 'Checking & Saving...' : 'Save Reading'}
        </button>
      </form>

      <div className="space-y-3">
        <h2 className="text-lg font-semibold text-ink">Recent Readings</h2>
        {loading ? (
          <div className="rounded-lg border border-border bg-surface p-4 text-sm text-muted">
            Loading readings...
          </div>
        ) : vitals.length === 0 ? (
          <div className="rounded-lg border border-border bg-surface p-4 text-sm text-muted">
            No readings recorded yet.
          </div>
        ) : (
          vitals.map((v) => (
            <div key={v.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface p-4">
              <div>
                <span className="font-medium text-ink">
                  {v.type === 'bp'
                    ? `BP: ${v.systolic}/${v.diastolic} ${v.unit}`
                    : `${v.type}: ${v.value} ${v.unit}`}
                </span>
                {(v.type === 'heart_rate' || v.type === 'weight') && (
                  <p className="text-xs text-muted">{RECORDED_ONLY_VITAL_NOTE}</p>
                )}
              </div>
              <span className="text-xs text-muted">{new Date(v.measuredAt).toLocaleString()}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export default function PatientVitalsPage() {
  return (
    <PortalShell expectedRole="patient" title="Add Reading">
      {() => <PatientVitalsContent />}
    </PortalShell>
  );
}
