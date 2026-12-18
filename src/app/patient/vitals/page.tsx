'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { PortalShell } from '@/components/PortalShell';
import { StatusBadge } from '@/components/StatusBadge';
import { getOfflineSubmitErrorMessage, getPatientCopy, isDeviceOffline, patientEn } from '@/lib/i18n';
import type { VitalType } from '@/lib/clinical/alerts';
import type { Language } from '@/types/database';

interface VitalRow {
  id: string;
  type: string;
  systolic: number | null;
  diastolic: number | null;
  value: number | null;
  unit: string;
  measuredAt: string;
}

function PatientVitalsContent({ language }: { language: Language }) {
  const t = getPatientCopy(language).vitals;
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
    const errCopy = getPatientCopy(language).vitals;
    try {
      const pRes = await fetch('/api/v1/patients?limit=1', { cache: 'no-store' });
      const pJson = await pRes.json();
      if (!pRes.ok) {
        setError(pJson?.message ?? errCopy.unableToLoad);
        return;
      }
      const pid = pJson.items?.[0]?.id as string | undefined;
      if (!pid) {
        setError(errCopy.noProfile);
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
      setError(errCopy.networkUnavailableLoad);
    } finally {
      setLoading(false);
    }
  }, [language]);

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
      setError(getOfflineSubmitErrorMessage(t.offlineUrgentSuffix, language));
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
        setError(json?.message ?? t.unableToSave);
        return;
      }
      if (json.callEmergency) {
        setUrgentBanner(
          t.urgentAlertMessageTemplate
            .replace(
              '{emergencyMessage}',
              language === 'hi' ? t.callNow : String(json.emergencyMessage ?? t.callNow)
            )
            .replace('{reason}', String(json.reason ?? t.urgentReadingFallback))
        );
      } else if (json.severity === 'watch') {
        setSuccess(
          t.watchAlertTemplate.replace('{reason}', String(json.reason ?? t.watchNoticeFallback))
        );
      } else if (json.evaluated === false) {
        setSuccess(
          t.recordedOnlySavedTemplate.replace(
            '{note}',
            language === 'hi' ? t.recordedOnlyNote : String(json.evaluationNote ?? t.recordedOnlyNote)
          )
        );
      } else {
        setSuccess(t.readingSavedOk);
      }
      setSystolic('');
      setDiastolic('');
      setValue('');
      await loadData();
    } catch {
      setError(getOfflineSubmitErrorMessage(t.offlineUrgentSuffix, language));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      {/* Always-visible emergency banner; /emergency helpline numbers work offline */}
      <div className="rounded-lg border border-status-urgent/40 bg-status-urgent-bg p-4">
        <p className="font-semibold text-status-urgent">
          {t.emergencyPrefix} <a href="tel:108" className="underline">108</a> {t.emergencyOr}{' '}
          <a href="tel:112" className="underline">112</a> {t.emergencySuffix}
        </p>
        <p className="text-xs text-ink">{t.thresholdsNote}</p>
      </div>

      {urgentBanner && (
        <div className="rounded-lg border-2 border-status-urgent bg-status-urgent-bg p-5">
          <div className="mb-2 flex items-center gap-2">
            <StatusBadge tone="urgent" label={t.urgentBadge} />
            <span className="text-lg font-semibold text-status-urgent">{t.callNow}</span>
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
        <h1 className="text-xl font-semibold text-ink">{t.formTitle}</h1>

        <div>
          <label htmlFor="vital-type" className="mb-1 block text-sm font-medium text-ink">
            {t.measurementTypeLabel}
          </label>
          <select
            id="vital-type"
            value={vitalType}
            onChange={(e) => setVitalType(e.target.value as VitalType)}
            className="min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
          >
            <option value="bp">{t.types.bp}</option>
            <option value="blood_glucose">{t.types.blood_glucose}</option>
            <option value="temperature">{t.types.temperature}</option>
            <option value="spo2">{t.types.spo2}</option>
            <option value="heart_rate">
              {t.types.heart_rate} — {t.recordedOnlyNote}
            </option>
            <option value="weight">
              {t.types.weight} — {t.recordedOnlyNote}
            </option>
          </select>
          {(vitalType === 'heart_rate' || vitalType === 'weight') && (
            <p className="mt-1 text-xs text-muted">{t.recordedOnlyNote}</p>
          )}
        </div>

        {vitalType === 'temperature' && (
          <div>
            <label htmlFor="temp-unit" className="mb-1 block text-sm font-medium text-ink">
              {t.tempUnitLabel}
            </label>
            <select
              id="temp-unit"
              value={tempUnit}
              onChange={(e) => setTempUnit(e.target.value as 'F' | 'C')}
              className="min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
            >
              <option value="F">{t.fahrenheit}</option>
              <option value="C">{t.celsius}</option>
            </select>
          </div>
        )}

        {vitalType === 'bp' ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="bp-sys" className="mb-1 block text-sm font-medium text-ink">
                {t.systolicLabel}
              </label>
              <input
                id="bp-sys"
                type="number"
                required
                min={40}
                max={320}
                value={systolic}
                onChange={(e) => setSystolic(e.target.value)}
                placeholder={t.systolicPlaceholder}
                className="min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
              />
            </div>
            <div>
              <label htmlFor="bp-dia" className="mb-1 block text-sm font-medium text-ink">
                {t.diastolicLabel}
              </label>
              <input
                id="bp-dia"
                type="number"
                required
                min={20}
                max={220}
                value={diastolic}
                onChange={(e) => setDiastolic(e.target.value)}
                placeholder={t.diastolicPlaceholder}
                className="min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
              />
            </div>
          </div>
        ) : (
          <div>
            <label htmlFor="vital-val" className="mb-1 block text-sm font-medium text-ink">
              {t.valueLabel}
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
          className="min-h-11 w-full rounded-md bg-primary px-4 py-2 text-base font-medium text-white disabled:opacity-60"
        >
          {submitting ? t.submitting : t.submitButton}
        </button>
      </form>

      <div className="space-y-3">
        <h2 className="text-lg font-semibold text-ink">{t.recentReadingsTitle}</h2>
        {loading ? (
          <div className="rounded-lg border border-border bg-surface p-4 text-sm text-muted">
            {t.loadingReadings}
          </div>
        ) : vitals.length === 0 ? (
          <div className="rounded-lg border border-border bg-surface p-4 text-sm text-muted">
            {t.noReadings}
          </div>
        ) : (
          vitals.map((v) => {
            const typeLabel = t.shortTypes[v.type as keyof typeof t.shortTypes] ?? v.type;
            return (
              <div
                key={v.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface p-4"
              >
                <div>
                  <span className="font-medium text-ink">
                    {v.type === 'bp'
                      ? `${t.shortTypes.bp}: ${v.systolic}/${v.diastolic} ${v.unit}`
                      : `${typeLabel}: ${v.value} ${v.unit}`}
                  </span>
                  {(v.type === 'heart_rate' || v.type === 'weight') && (
                    <p className="text-xs text-muted">{t.recordedOnlyNote}</p>
                  )}
                </div>
                <span className="text-xs text-muted">
                  {new Date(v.measuredAt).toLocaleString(language === 'hi' ? 'hi-IN' : 'en-IN')}
                </span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export default function PatientVitalsPage() {
  return (
    <PortalShell
      expectedRole="patient"
      title={patientEn.shell.titles.vitals}
      titleHi={getPatientCopy('hi').shell.titles.vitals}
    >
      {(actor) => <PatientVitalsContent language={actor.language} />}
    </PortalShell>
  );
}
