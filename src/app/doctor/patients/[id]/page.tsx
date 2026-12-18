'use client';

import React, { use, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { PortalShell } from '@/components/PortalShell';
import { Icon } from '@/components/Icon';
import { StatusBadge } from '@/components/StatusBadge';
import { PatientTimelineView } from '@/components/PatientTimelineView';
import { getCopy } from '@/lib/i18n';
import type { Language } from '@/types/database';
import {
  findAllergyMatches,
  formatAllergyWarningText,
  formatUnverifiedAllergyNoticeText,
} from '@/lib/clinical/allergy-check';
import { calculatePrescriptionSavings } from '@/lib/pharmacy/savings';
import { RECORDED_ONLY_VITAL_NOTE } from '@/lib/clinical/alerts';

interface MedicineOption {
  id: string;
  genericName: string;
  strength: string;
  form: string;
  conditionTag?: string | null;
  unitPriceInr?: number;
  marketPriceInr?: number;
}

interface PatientSummaryPayload {
  patient: {
    id: string;
    fullName: string | null;
    dob: string | null;
    sex: string | null;
    bloodGroup: string | null;
    village: { name: string; district: string } | null;
  };
  conditions: Array<{ id: string; name: string; status: string; verified: boolean }>;
  allergies: Array<{ id: string; substance: string; severity: 'mild' | 'moderate' | 'severe'; verifiedBy: string | null }>;
  encounters: Array<{ id: string; complaints: string; diagnosis: string; followUpOn: string | null; createdAt: string }>;
  prescriptions: Array<{
    id: string;
    status: string;
    createdAt: string;
    items: Array<{
      id: string;
      genericName: string;
      strength: string;
      dose: string;
      timesPerDay: number;
      startDate: string;
      endDate: string;
    }>;
  }>;
  sinceLastVisit15d: {
    vitals: Array<{ id: string; type: string; systolic: number | null; diastolic: number | null; value: number | null; unit: string; measured_at: string }>;
    checkins: Array<{
      id: string;
      due_on: string;
      summary: string | null;
      side_effects: string[];
      answers_json: Record<string, unknown>;
      status: string;
    }>;
    alerts: Array<{ id: string; severity: string; reason: string; status: string; created_at: string }>;
  };
}

interface RxDraftItem {
  medicineId: string;
  dose: string;
  timesPerDay: number;
  unitsPerDose: number;
  startDate: string;
  endDate: string;
  instructions: string;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDaysIso(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function DoctorPatientWorkspace({
  patientId,
  language = 'en',
}: {
  patientId: string;
  language?: Language;
}) {
  const allergyCopy = getCopy(language).clinical.allergy;
  const searchParams = useSearchParams();
  const appointmentId = searchParams.get('appointmentId') ?? undefined;

  const [summary, setSummary] = useState<PatientSummaryPayload | null>(null);
  const [medicines, setMedicines] = useState<MedicineOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Encounter form
  const [complaints, setComplaints] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [notes, setNotes] = useState('');
  const [followUpOn, setFollowUpOn] = useState(addDaysIso(15));
  const [activeEncounterId, setActiveEncounterId] = useState<string | null>(null);

  // Prescription builder
  const [rxItems, setRxItems] = useState<RxDraftItem[]>([]);
  const [ackAllergy, setAckAllergy] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const rxSavings = useMemo(
    () => calculatePrescriptionSavings(rxItems, medicines),
    [rxItems, medicines]
  );

  // Thresholds editor
  const [bpSysUrgent, setBpSysUrgent] = useState('180');
  const [bpDiaUrgent, setBpDiaUrgent] = useState('120');
  const [glucoseLowUrgent, setGlucoseLowUrgent] = useState('70');
  const [glucoseHighUrgent, setGlucoseHighUrgent] = useState('300');
  const [savingThresholds, setSavingThresholds] = useState(false);

  // Specialist referral form
  const [refFacility, setRefFacility] = useState('');
  const [refSpeciality, setRefSpeciality] = useState('');
  const [refUrgency, setRefUrgency] = useState<'routine' | 'urgent' | 'emergency'>('routine');
  const [refDueBy, setRefDueBy] = useState(addDaysIso(7));
  const [refNote, setRefNote] = useState('');
  const [savingRef, setSavingRef] = useState(false);

  const fetchWorkspace = useCallback(async () => {
    try {
      const [sumRes, medRes, thRes] = await Promise.all([
        fetch(`/api/v1/patients/${patientId}/summary`, { cache: 'no-store' }),
        fetch('/api/v1/medicines?limit=100', { cache: 'no-store' }),
        fetch(`/api/v1/patients/${patientId}/thresholds`, { cache: 'no-store' }),
      ]);
      const [sumJson, medJson, thJson] = await Promise.all([
        sumRes.json(),
        medRes.json(),
        thRes.json(),
      ]);
      if (!sumRes.ok) {
        setError(sumJson?.message ?? 'Unable to load patient summary');
        return;
      }
      setError(null);
      setSummary(sumJson as PatientSummaryPayload);
      const medItems = (medJson.items ?? []) as MedicineOption[];
      setMedicines(medItems);

      if (medItems.length > 0 && rxItems.length === 0) {
        setRxItems([
          {
            medicineId: medItems[0]!.id,
            dose: '1 tablet',
            timesPerDay: 2,
            unitsPerDose: 1,
            startDate: todayIso(),
            endDate: addDaysIso(14),
            instructions: 'After meals',
          },
        ]);
      }

      const thItems = (thJson.items ?? []) as Array<{
        type: string;
        urgentLow: number | null;
        urgentHigh: number | null;
      }>;
      for (const th of thItems) {
        if (th.type === 'bp_systolic' && th.urgentHigh !== null) setBpSysUrgent(String(th.urgentHigh));
        if (th.type === 'bp_diastolic' && th.urgentHigh !== null) setBpDiaUrgent(String(th.urgentHigh));
        if (th.type === 'blood_glucose') {
          if (th.urgentLow !== null) setGlucoseLowUrgent(String(th.urgentLow));
          if (th.urgentHigh !== null) setGlucoseHighUrgent(String(th.urgentHigh));
        }
      }
    } catch {
      setError('Network error loading doctor workspace');
    } finally {
      setLoading(false);
    }
  }, [patientId, rxItems.length]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void fetchWorkspace();
    });
    return () => {
      active = false;
    };
  }, [fetchWorkspace]);

  async function loadWorkspace() {
    setLoading(true);
    setError(null);
    await fetchWorkspace();
  }

  const allergyCheck = useMemo(() => {
    if (!summary) return { verified: [], unverified: [] };
    const medMap = new Map(medicines.map((m) => [m.id, m.genericName]));
    return findAllergyMatches(
      rxItems.map((item) => ({
        medicineId: item.medicineId,
        genericName: medMap.get(item.medicineId) ?? '',
      })),
      summary.allergies
    );
  }, [summary, medicines, rxItems]);

  async function handleSaveEncounterAndRx(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setSuccess(null);

    try {
      let encId = activeEncounterId;
      if (!encId) {
        const encRes = await fetch('/api/v1/encounters', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Idempotency-Key': crypto.randomUUID(),
          },
          body: JSON.stringify({
            patientId,
            appointmentId,
            complaints,
            diagnosis,
            notes,
            followUpOn: followUpOn || undefined,
          }),
        });
        const encJson = await encRes.json();
        if (!encRes.ok) {
          setError(encJson?.message ?? 'Unable to save encounter');
          return;
        }
        encId = encJson.encounterId as string;
        setActiveEncounterId(encId);
      }

      if (rxItems.length > 0) {
        const rxRes = await fetch('/api/v1/prescriptions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Idempotency-Key': crypto.randomUUID(),
          },
          body: JSON.stringify({
            encounterId: encId,
            patientId,
            items: rxItems,
            acknowledgeAllergyWarning: ackAllergy,
          }),
        });
        const rxJson = await rxRes.json();
        if (!rxRes.ok) {
          setError(rxJson?.message ?? 'Encounter saved, but prescription was blocked');
          return;
        }
      }

      setComplaints('');
      setDiagnosis('');
      setNotes('');
      setActiveEncounterId(null);
      setAckAllergy(false);
      setSuccess('Visit encounter and prescription completed. Patient can now see this on their timeline.');
      await loadWorkspace();
    } catch {
      setError('Network error saving visit');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSaveThresholds(e: React.FormEvent) {
    e.preventDefault();
    setSavingThresholds(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(`/api/v1/patients/${patientId}/thresholds`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: JSON.stringify({
          thresholds: [
            {
              type: 'bp_systolic',
              urgentLow: null,
              urgentHigh: Number(bpSysUrgent),
              watchLow: null,
              watchHigh: null,
            },
            {
              type: 'bp_diastolic',
              urgentLow: null,
              urgentHigh: Number(bpDiaUrgent),
              watchLow: null,
              watchHigh: null,
            },
            {
              type: 'blood_glucose',
              urgentLow: Number(glucoseLowUrgent),
              urgentHigh: Number(glucoseHighUrgent),
              watchLow: null,
              watchHigh: null,
            },
          ],
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.message ?? 'Unable to update thresholds');
        return;
      }
      setSuccess('Updated patient urgent thresholds.');
    } catch {
      setError('Network error updating thresholds');
    } finally {
      setSavingThresholds(false);
    }
  }

  async function handleCreateReferral(e: React.FormEvent) {
    e.preventDefault();
    setSavingRef(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch('/api/v1/referrals', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: JSON.stringify({
          patientId,
          facility: refFacility,
          speciality: refSpeciality,
          urgency: refUrgency,
          dueBy: refDueBy,
          note: refNote,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.message ?? 'Unable to create referral');
        return;
      }
      setRefFacility('');
      setRefSpeciality('');
      setRefNote('');
      setSuccess(`Specialist referral created (due by ${json.dueBy}).`);
    } catch {
      setError('Network error creating referral');
    } finally {
      setSavingRef(false);
    }
  }

  if (loading) {
    return (
      <div className="rounded-lg border border-border bg-surface p-6 text-base text-muted">
        Loading patient summary...
      </div>
    );
  }

  if (!summary) {
    return (
      <div className="rounded-lg border border-status-urgent/30 bg-status-urgent-bg p-6 text-sm text-status-urgent">
        {error ?? 'Unable to load patient summary'}
      </div>
    );
  }

  return (
    <div className="space-y-6">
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

      {/* Allergies & Conditions Banner */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-border bg-surface p-4">
          <h2 className="mb-2 text-base font-semibold text-ink">Recorded Allergies</h2>
          {summary.allergies.length === 0 ? (
            <p className="text-sm text-muted">No recorded allergies.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {summary.allergies.map((a) => (
                <StatusBadge key={a.id} tone="urgent" label={`${a.substance} (${a.severity})`} />
              ))}
            </div>
          )}
        </div>

        <div className="rounded-lg border border-border bg-surface p-4">
          <h2 className="mb-2 text-base font-semibold text-ink">Verified Conditions</h2>
          {summary.conditions.length === 0 ? (
            <p className="text-sm text-muted">No verified conditions yet.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {summary.conditions.map((c) => (
                <StatusBadge
                  key={c.id}
                  tone={c.verified ? 'ok' : 'warn'}
                  label={`${c.name} (${c.status})`}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Since Last Visit (Last 15 Days) */}
      <div className="rounded-lg border border-primary/30 bg-surface p-5 space-y-4">
        <h2 className="text-lg font-semibold text-ink">Since Last Visit (Last 15 Days)</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-md border border-border bg-canvas p-3">
            <p className="text-xs font-medium uppercase text-muted">Vitals Recorded</p>
            <p className="mt-1 text-xl font-semibold text-ink">
              {summary.sinceLastVisit15d.vitals.length}
            </p>
          </div>
          <div className="rounded-md border border-border bg-canvas p-3">
            <p className="text-xs font-medium uppercase text-muted">Weekly Check-ins</p>
            <p className="mt-1 text-xl font-semibold text-ink">
              {summary.sinceLastVisit15d.checkins.length}
            </p>
          </div>
          <div className="rounded-md border border-border bg-canvas p-3">
            <p className="text-xs font-medium uppercase text-muted">Alerts (15d)</p>
            <p className="mt-1 text-xl font-semibold text-ink">
              {summary.sinceLastVisit15d.alerts.length}
            </p>
          </div>
        </div>

        {summary.sinceLastVisit15d.alerts.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-sm font-medium text-ink">Recent Alerts</h3>
            {summary.sinceLastVisit15d.alerts.map((al) => (
              <div
                key={al.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-status-urgent/30 bg-status-urgent-bg p-3 text-sm"
              >
                <span className="font-medium text-ink">{al.reason}</span>
                <StatusBadge
                  tone={al.severity === 'urgent' ? 'urgent' : 'warn'}
                  label={`${al.severity} · ${al.status}`}
                />
              </div>
            ))}
          </div>
        )}

        {summary.sinceLastVisit15d.vitals.length > 0 && (
          <div className="space-y-1">
            <h3 className="text-sm font-medium text-ink">Recent Vitals</h3>
            <ul className="space-y-1 text-sm text-ink">
              {summary.sinceLastVisit15d.vitals.slice(0, 5).map((v) => (
                <li key={v.id}>
                  {v.type === 'bp'
                    ? `BP ${v.systolic}/${v.diastolic} ${v.unit}`
                    : `${v.type} ${v.value} ${v.unit}`}{' '}
                  {(v.type === 'heart_rate' || v.type === 'weight') && (
                    <span className="text-xs text-muted">({RECORDED_ONLY_VITAL_NOTE}) </span>
                  )}
                  <span className="text-xs text-muted">
                    ({new Date(v.measured_at).toLocaleString()})
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {summary.sinceLastVisit15d.checkins.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-sm font-medium text-ink">7-Day Check-ins (Summary & Raw Answers)</h3>
            {summary.sinceLastVisit15d.checkins.map((ci) => (
              <div key={ci.id} className="rounded border border-border bg-canvas p-3 text-sm">
                <p className="font-medium text-ink">
                  {ci.due_on} —{' '}
                  {ci.summary
                    ? `Machine-generated, reviewed by clinician: ${ci.summary}`
                    : 'No machine summary (raw answers below)'}
                </p>
                <pre className="mt-1 overflow-auto text-xs text-muted whitespace-pre-wrap">
                  {JSON.stringify(ci.answers_json)}
                </pre>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* New Encounter & Prescription Form */}
      <form
        onSubmit={handleSaveEncounterAndRx}
        className="space-y-4 rounded-lg border border-border bg-surface p-5"
      >
        <h2 className="text-lg font-semibold text-ink">Record Encounter & Prescription</h2>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="enc-complaints" className="mb-1 block text-sm font-medium text-ink">
              Chief Complaints
            </label>
            <input
              id="enc-complaints"
              type="text"
              required={!activeEncounterId}
              value={complaints}
              onChange={(e) => setComplaints(e.target.value)}
              placeholder="e.g. Headache and elevated BP"
              className="min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
            />
          </div>
          <div>
            <label htmlFor="enc-diagnosis" className="mb-1 block text-sm font-medium text-ink">
              Diagnosis
            </label>
            <input
              id="enc-diagnosis"
              type="text"
              required={!activeEncounterId}
              value={diagnosis}
              onChange={(e) => setDiagnosis(e.target.value)}
              placeholder="e.g. Essential Hypertension"
              className="min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
            />
          </div>
          <div>
            <label htmlFor="enc-followup" className="mb-1 block text-sm font-medium text-ink">
              Follow-up Date (15-day cycle)
            </label>
            <input
              id="enc-followup"
              type="date"
              value={followUpOn}
              onChange={(e) => setFollowUpOn(e.target.value)}
              className="min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
            />
          </div>
          <div>
            <label htmlFor="enc-notes" className="mb-1 block text-sm font-medium text-ink">
              Clinical Notes
            </label>
            <input
              id="enc-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
            />
          </div>
        </div>

        <div className="space-y-3 border-t border-border pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-medium text-ink">Prescribed Medicines</h3>
              <p className="text-xs text-muted">{allergyCopy.disclaimer}</p>
            </div>
            {medicines.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setRxItems((prev) => [
                    ...prev,
                    {
                      medicineId: medicines[0]!.id,
                      dose: '1 tablet',
                      timesPerDay: 1,
                      unitsPerDose: 1,
                      startDate: todayIso(),
                      endDate: addDaysIso(14),
                      instructions: '',
                    },
                  ])
                }
                className="min-h-11 rounded-md border border-border bg-canvas px-3 text-sm text-ink"
              >
                Add Medicine
              </button>
            )}
          </div>

          {rxItems.map((item, idx) => (
            <div
              key={idx}
              className="grid grid-cols-1 gap-3 rounded-md border border-border bg-canvas p-3 sm:grid-cols-3"
            >
              <select
                value={item.medicineId}
                onChange={(e) =>
                  setRxItems((prev) =>
                    prev.map((r, i) => (i === idx ? { ...r, medicineId: e.target.value } : r))
                  )
                }
                className="min-h-11 rounded-md border border-border bg-surface px-2 text-sm text-ink"
              >
                {medicines.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.conditionTag ? `[${m.conditionTag}] ` : ''}
                    {m.genericName} ({m.strength} {m.form})
                    {m.unitPriceInr ? ` — ₹${m.unitPriceInr} vs ₹${m.marketPriceInr ?? '-'} mkt` : ''}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={item.dose}
                onChange={(e) =>
                  setRxItems((prev) =>
                    prev.map((r, i) => (i === idx ? { ...r, dose: e.target.value } : r))
                  )
                }
                placeholder="Dose"
                className="min-h-11 rounded-md border border-border bg-surface px-2 text-sm text-ink"
              />
              <div className="flex gap-2">
                <input
                  type="number"
                  min={1}
                  max={6}
                  value={item.timesPerDay}
                  onChange={(e) =>
                    setRxItems((prev) =>
                      prev.map((r, i) =>
                        i === idx ? { ...r, timesPerDay: Number(e.target.value) || 1 } : r
                      )
                    )
                  }
                  aria-label="Times per day"
                  className="min-h-11 w-20 rounded-md border border-border bg-surface px-2 text-sm text-ink"
                />
                <button
                  type="button"
                  onClick={() => setRxItems((prev) => prev.filter((_, i) => i !== idx))}
                  className="min-h-11 rounded-md border border-status-urgent/40 px-3 text-xs text-status-urgent"
                >
                  Remove
                </button>
              </div>
            </div>
          ))}

          {allergyCheck.unverified.length > 0 && (
            <div
              role="note"
              className="rounded-md border border-dashed border-info/50 bg-info-bg p-3 text-sm text-ink"
            >
              <div className="flex items-start gap-2">
                <Icon name="info" size={18} className="mt-0.5 shrink-0 text-info" />
                <div className="space-y-1">
                  {allergyCheck.unverified.map((w, idx) => (
                    <p key={`${w.medicineId}-${w.allergySubstance}-${idx}`}>
                      {formatUnverifiedAllergyNoticeText(w, language)}
                    </p>
                  ))}
                  <p className="text-xs text-muted">{allergyCopy.disclaimer}</p>
                </div>
              </div>
            </div>
          )}

          {allergyCheck.verified.length > 0 && (
            <div className="rounded-md border border-status-urgent/40 bg-status-urgent-bg p-4">
              <p className="flex items-center gap-2 font-medium text-status-urgent">
                <Icon name="urgent" size={18} className="shrink-0" />
                <span>
                  {allergyCopy.verifiedTitle}:{' '}
                  {allergyCheck.verified.map(formatAllergyWarningText).join('; ')}
                </span>
              </p>
              <p className="mt-1 text-xs text-muted">{allergyCopy.disclaimer}</p>
              <label className="mt-2 inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm text-ink">
                <input
                  type="checkbox"
                  checked={ackAllergy}
                  onChange={(e) => setAckAllergy(e.target.checked)}
                />
                <span>I acknowledge this allergy warning and confirm prescribing anyway.</span>
              </label>
            </div>
          )}
        </div>

        {rxItems.length > 0 && (
          <div className="rounded-md border border-status-ok/35 bg-status-ok-bg px-4 py-3 text-sm text-status-ok">
            <span className="font-semibold">
              Saves ₹{rxSavings.savingsInr.toFixed(2)} versus market
            </span>{' '}
            across {rxSavings.totalUnits} units (clinic ₹{rxSavings.clinicCostInr.toFixed(2)} vs
            market ₹{rxSavings.marketCostInr.toFixed(2)} — illustrative demo prices).
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="min-h-11 rounded-md bg-primary px-5 text-base font-medium text-white disabled:opacity-60"
        >
          {submitting ? 'Saving Visit...' : 'Complete Visit & Issue Prescription'}
        </button>
      </form>

      {/* Editable Patient Thresholds */}
      <form
        onSubmit={handleSaveThresholds}
        className="space-y-4 rounded-lg border border-border bg-surface p-5"
      >
        <h2 className="text-lg font-semibold text-ink">Patient Urgent Alert Thresholds</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="th-sys" className="mb-1 block text-sm font-medium text-ink">
              BP Systolic Urgent (&ge; mmHg)
            </label>
            <input
              id="th-sys"
              type="number"
              value={bpSysUrgent}
              onChange={(e) => setBpSysUrgent(e.target.value)}
              className="min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
            />
          </div>
          <div>
            <label htmlFor="th-dia" className="mb-1 block text-sm font-medium text-ink">
              BP Diastolic Urgent (&ge; mmHg)
            </label>
            <input
              id="th-dia"
              type="number"
              value={bpDiaUrgent}
              onChange={(e) => setBpDiaUrgent(e.target.value)}
              className="min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
            />
          </div>
          <div>
            <label htmlFor="th-gl-low" className="mb-1 block text-sm font-medium text-ink">
              Blood Glucose Low (&lt; mg/dL)
            </label>
            <input
              id="th-gl-low"
              type="number"
              value={glucoseLowUrgent}
              onChange={(e) => setGlucoseLowUrgent(e.target.value)}
              className="min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
            />
          </div>
          <div>
            <label htmlFor="th-gl-high" className="mb-1 block text-sm font-medium text-ink">
              Blood Glucose High (&gt; mg/dL)
            </label>
            <input
              id="th-gl-high"
              type="number"
              value={glucoseHighUrgent}
              onChange={(e) => setGlucoseHighUrgent(e.target.value)}
              className="min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={savingThresholds}
          className="min-h-11 rounded-md border border-border bg-canvas px-4 text-sm font-medium text-ink"
        >
          {savingThresholds ? 'Saving...' : 'Save Thresholds'}
        </button>
      </form>

      {/* Specialist Referral Form */}
      <form
        onSubmit={handleCreateReferral}
        className="space-y-4 rounded-lg border border-border bg-surface p-5"
      >
        <h2 className="text-lg font-semibold text-ink">Refer to Specialist</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="ref-facility" className="mb-1 block text-sm font-medium text-ink">
              Hospital / Specialist Facility
            </label>
            <input
              id="ref-facility"
              type="text"
              required
              value={refFacility}
              onChange={(e) => setRefFacility(e.target.value)}
              placeholder="e.g. District Hospital Barabanki"
              className="min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
            />
          </div>
          <div>
            <label htmlFor="ref-spec" className="mb-1 block text-sm font-medium text-ink">
              Speciality
            </label>
            <input
              id="ref-spec"
              type="text"
              required
              value={refSpeciality}
              onChange={(e) => setRefSpeciality(e.target.value)}
              placeholder="e.g. Cardiology"
              className="min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
            />
          </div>
          <div>
            <label htmlFor="ref-urgency" className="mb-1 block text-sm font-medium text-ink">
              Urgency
            </label>
            <select
              id="ref-urgency"
              value={refUrgency}
              onChange={(e) => setRefUrgency(e.target.value as 'routine' | 'urgent' | 'emergency')}
              className="min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
            >
              <option value="routine">Routine</option>
              <option value="urgent">Urgent</option>
              <option value="emergency">Emergency</option>
            </select>
          </div>
          <div>
            <label htmlFor="ref-due" className="mb-1 block text-sm font-medium text-ink">
              Due By
            </label>
            <input
              id="ref-due"
              type="date"
              required
              value={refDueBy}
              onChange={(e) => setRefDueBy(e.target.value)}
              className="min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="ref-note" className="mb-1 block text-sm font-medium text-ink">
              Reason / Note
            </label>
            <input
              id="ref-note"
              type="text"
              value={refNote}
              onChange={(e) => setRefNote(e.target.value)}
              className="min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={savingRef}
          className="min-h-11 rounded-md bg-primary px-5 text-sm font-medium text-white disabled:opacity-60"
        >
          {savingRef ? 'Creating Referral...' : 'Create Referral'}
        </button>
      </form>

      <PatientTimelineView patientId={patientId} canReview={true} />
    </div>
  );
}

export default function DoctorPatientDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);

  return (
    <PortalShell expectedRole="doctor" title="Patient Summary">
      {(actor) => (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Link
              href="/doctor/queue"
              className="inline-flex min-h-11 items-center rounded-md border border-border bg-surface px-4 text-sm text-ink"
            >
              Back to Queue
            </Link>
            <Link
              href="/doctor"
              className="inline-flex min-h-11 items-center rounded-md border border-border bg-surface px-4 text-sm text-ink"
            >
              All Patients
            </Link>
          </div>
          <DoctorPatientWorkspace patientId={id} language={actor.language} />
        </div>
      )}
    </PortalShell>
  );
}
