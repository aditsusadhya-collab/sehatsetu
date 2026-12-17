'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { PortalShell } from '@/components/PortalShell';
import { StatusBadge } from '@/components/StatusBadge';
import { getOfflineSubmitErrorMessage, getPatientCopy, isDeviceOffline, patientEn } from '@/lib/i18n';
import type { Language } from '@/types/database';

interface ReminderItem {
  doseLogId: string;
  medicineName: string;
  form: string;
  dose: string;
  instructions: string;
  dueAt: string;
  status: 'pending' | 'taken' | 'missed' | 'skipped';
}

interface PrescriptionSummary {
  id: string;
  status: string;
  createdAt: string;
  items: Array<{ id: string; genericName: string; strength: string; dose: string }>;
}

interface DeliveryRequestRow {
  id: string;
  prescriptionId: string;
  status: string;
  createdAt: string;
}

function PatientMedicinesContent({ language }: { language: Language }) {
  const t = getPatientCopy(language).medicines;
  const [items, setItems] = useState<ReminderItem[]>([]);
  const [prescriptions, setPrescriptions] = useState<PrescriptionSummary[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryRequestRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const fetchReminders = useCallback(async () => {
    const errCopy = getPatientCopy(language).medicines;
    try {
      const [remRes, patRes, delRes] = await Promise.all([
        fetch('/api/v1/reminders?limit=30', { cache: 'no-store' }),
        fetch('/api/v1/patients?limit=1', { cache: 'no-store' }),
        fetch('/api/v1/delivery-requests?limit=10', { cache: 'no-store' }),
      ]);
      const [remJson, patJson, delJson] = await Promise.all([
        remRes.json(),
        patRes.json(),
        delRes.json(),
      ]);
      if (!remRes.ok) {
        setError(remJson?.message ?? errCopy.unableToLoad);
        return;
      }
      setError(null);
      setItems((remJson.items ?? []) as ReminderItem[]);
      setDeliveries((delJson.items ?? []) as DeliveryRequestRow[]);
      const pid = patJson.items?.[0]?.id as string | undefined;
      if (pid) {
        const sumRes = await fetch(`/api/v1/patients/${pid}/summary`, { cache: 'no-store' });
        if (sumRes.ok) {
          const sumJson = await sumRes.json();
          setPrescriptions((sumJson.prescriptions ?? []) as PrescriptionSummary[]);
        }
      }
    } catch {
      setError(errCopy.networkErrorLoad);
    } finally {
      setLoading(false);
    }
  }, [language]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void fetchReminders();
    });
    return () => {
      active = false;
    };
  }, [fetchReminders]);

  function loadReminders() {
    setLoading(true);
    setError(null);
    void fetchReminders();
  }

  async function markDose(doseLogId: string, status: 'taken' | 'skipped' | 'missed') {
    setBusyId(doseLogId);
    setError(null);
    if (isDeviceOffline()) {
      setError(getOfflineSubmitErrorMessage(undefined, language));
      setBusyId(null);
      return;
    }
    try {
      const res = await fetch('/api/v1/dose-logs', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: JSON.stringify({ doseLogId, status }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.message ?? t.unableToSaveDose);
        return;
      }
      setItems((prev) =>
        prev.map((item) => (item.doseLogId === doseLogId ? { ...item, status } : item))
      );
    } catch {
      setError(getOfflineSubmitErrorMessage(undefined, language));
    } finally {
      setBusyId(null);
    }
  }

  async function requestDelivery(prescriptionId: string) {
    setBusyId(prescriptionId);
    setError(null);
    setSuccess(null);
    if (isDeviceOffline()) {
      setError(getOfflineSubmitErrorMessage(undefined, language));
      setBusyId(null);
      return;
    }
    try {
      const res = await fetch('/api/v1/delivery-requests', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: JSON.stringify({ prescriptionId }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.message ?? t.unableToRequestDelivery);
        return;
      }
      setSuccess(t.deliverySuccess);
      await loadReminders();
    } catch {
      setError(getOfflineSubmitErrorMessage(undefined, language));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface p-5">
        <div>
          <h1 className="text-xl font-semibold text-ink">{t.title}</h1>
          <p className="text-sm text-muted">{t.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={loadReminders}
          className="min-h-11 rounded-md border border-border bg-surface px-4 text-sm text-ink"
        >
          {t.refresh}
        </button>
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

      {!loading && prescriptions.length > 0 && (
        <div className="rounded-lg border border-border bg-surface p-4 space-y-3">
          <h2 className="text-base font-semibold text-ink">{t.activePrescriptionsTitle}</h2>
          {prescriptions.map((rx) => {
            const existingDel = deliveries.find((d) => d.prescriptionId === rx.id);
            const delStatus = existingDel
              ? t.deliveryStatus[existingDel.status as keyof typeof t.deliveryStatus] ??
                existingDel.status
              : '';
            return (
              <div key={rx.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-border bg-canvas p-3">
                <div className="text-sm text-ink">
                  {rx.items.map((it) => `${it.genericName} ${it.strength}`).join(', ') ||
                    t.prescriptionFallback}
                </div>
                {existingDel ? (
                  <StatusBadge tone="ok" label={`${t.deliveryPrefix} ${delStatus}`} />
                ) : (
                  <button
                    type="button"
                    disabled={busyId === rx.id}
                    onClick={() => requestDelivery(rx.id)}
                    className="min-h-11 rounded-md bg-primary px-3 py-2 text-sm font-medium text-white"
                  >
                    {t.requestDeliveryButton}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {loading ? (
        <div className="rounded-lg border border-border bg-surface p-6 text-base text-muted">
          {t.loadingReminders}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-border bg-surface p-6 text-base text-muted">
          {t.noReminders}
        </div>
      ) : (
        items.map((item) => (
          <div key={item.doseLogId} className="rounded-lg border border-border bg-surface p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-medium text-ink">
                  {item.medicineName} ({item.dose})
                </h2>
                <p className="text-sm text-muted">
                  {t.dueLabel}{' '}
                  {new Date(item.dueAt).toLocaleString(language === 'hi' ? 'hi-IN' : 'en-IN')}
                  {item.instructions ? ` · ${item.instructions}` : ''}
                </p>
              </div>
              <StatusBadge
                tone={
                  item.status === 'taken'
                    ? 'ok'
                    : item.status === 'missed'
                    ? 'urgent'
                    : 'warn'
                }
                label={t.doseStatus[item.status] ?? item.status}
              />
            </div>

            {item.status === 'pending' && (
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busyId === item.doseLogId}
                  onClick={() => markDose(item.doseLogId, 'taken')}
                  className="min-h-11 rounded-md bg-primary px-4 text-sm font-medium text-white disabled:opacity-60"
                >
                  {t.markTaken}
                </button>
                <button
                  type="button"
                  disabled={busyId === item.doseLogId}
                  onClick={() => markDose(item.doseLogId, 'skipped')}
                  className="min-h-11 rounded-md border border-border bg-canvas px-4 text-sm text-ink disabled:opacity-60"
                >
                  {t.skip}
                </button>
              </div>
            )}
          </div>
        ))
      )}
    </div>
  );
}

export default function PatientMedicinesPage() {
  return (
    <PortalShell
      expectedRole="patient"
      title={patientEn.shell.titles.medicines}
      titleHi={getPatientCopy('hi').shell.titles.medicines}
    >
      {(actor) => <PatientMedicinesContent language={actor.language} />}
    </PortalShell>
  );
}
