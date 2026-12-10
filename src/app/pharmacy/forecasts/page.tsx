'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Icon } from '@/components/Icon';
import { BarDrawChart } from '@/components/motion/BarDrawChart';
import { MotionStatNumber } from '@/components/motion/LazyMotionWrappers';
import { PortalShell } from '@/components/PortalShell';
import { StatusBadge } from '@/components/StatusBadge';
import { useLivePolling } from '@/lib/hooks/useLivePolling';

interface ForecastItem {
  medicineId: string;
  genericName: string;
  strength: string;
  conditionTag: string | null;
  unitPriceInr: number;
  marketPriceInr: number;
  predictedNeed: number;
  usableStock: number;
  totalOnHand: number;
  expiringWastedUnits: number;
  reorderQty: number;
  explanation: string;
  alternatives: Array<{
    id: string;
    genericName: string;
    strength: string;
    unitPriceInr: number;
    marketPriceInr: number;
    savingsPerUnitInr: number;
  }>;
}

interface VillageShare {
  conditionName: string;
  patientCount: number;
  sharePct: number;
}

function ForecastsContent() {
  const [items, setItems] = useState<ForecastItem[]>([]);
  const [villageShares, setVillageShares] = useState<VillageShare[]>([]);
  const [bufferPct, setBufferPct] = useState(0.2);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchForecasts = useCallback(async () => {
    try {
      const res = await fetch(`/api/v1/forecasts?buffer=${bufferPct}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.message ?? 'Unable to load 30-day forecast');
        return;
      }
      setError(null);
      setItems((json.items ?? []) as ForecastItem[]);
      setVillageShares((json.villageShares ?? []) as VillageShare[]);
    } catch {
      setError('Network error computing forecast');
    } finally {
      setLoading(false);
    }
  }, [bufferPct]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void fetchForecasts();
    });
    return () => {
      active = false;
    };
  }, [fetchForecasts]);

  const { lastUpdatedLabel } = useLivePolling(fetchForecasts, 30000);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface p-5">
        <div>
          <h1 className="flex items-center gap-2 font-serif text-xl font-bold text-primary-dark">
            <Icon name="clipboard" size={20} />
            <span>30-Day Medicine Demand Forecast</span>
          </h1>
          <p className="text-sm text-muted">
            Computed from active verified prescriptions + average non-Rx dispensing, minus expiring stock.
            {lastUpdatedLabel && (
              <span className="ml-2 font-mono text-xs text-primary-dark tabular-nums">
                · Last updated: {lastUpdatedLabel}
              </span>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="buffer-sel" className="text-sm text-ink">
            Safety Buffer:
          </label>
          <select
            id="buffer-sel"
            value={bufferPct}
            onChange={(e) => setBufferPct(Number(e.target.value))}
            className="min-h-11 rounded-md border border-border bg-surface px-3 text-sm text-ink"
          >
            <option value={0.1}>10%</option>
            <option value={0.2}>20% (Default)</option>
            <option value={0.3}>30%</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-status-urgent/30 bg-status-urgent-bg p-4 text-sm text-status-urgent">
          {error}
        </div>
      )}

      <div className="rounded-lg border border-border bg-surface p-5">
        <h2 className="mb-2 text-base font-semibold text-ink">
          Village Condition Aggregates (Privacy Protected)
        </h2>
        {villageShares.length === 0 ? (
          <p className="text-sm text-muted">
            No condition group has 5 or more patients yet (groups smaller than 5 are hidden to protect patient privacy).
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {villageShares.map((vs) => (
              <span
                key={vs.conditionName}
                className="rounded-md border border-border bg-canvas px-3 py-1.5 text-sm text-ink"
              >
                {vs.conditionName}: {vs.sharePct}% ({vs.patientCount} patients)
              </span>
            ))}
          </div>
        )}
      </div>

      {loading ? (
        <div className="rounded-lg border border-border bg-surface p-6 text-base text-muted">
          Calculating 30-day stock demand...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-border bg-surface p-6 text-base text-muted">
          No medicines configured for forecast yet.
        </div>
      ) : (
        items.map((item) => (
          <div key={item.medicineId} className="rounded-lg border border-border bg-surface p-5 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-lg font-medium text-ink">
                  {item.genericName} {item.strength}
                </h3>
                <p className="text-sm text-muted">
                  Condition: {item.conditionTag ?? 'General'} · Jan Aushadhi ₹{item.unitPriceInr} (vs ₹{item.marketPriceInr} market)
                </p>
              </div>
              <StatusBadge
                tone={item.reorderQty > 0 ? 'warn' : 'ok'}
                label={item.reorderQty > 0 ? `Reorder ${item.reorderQty}` : 'Stock Sufficient'}
              />
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded border border-border bg-canvas p-3">
                <p className="text-xs text-muted">30d Need</p>
                <p className="text-lg font-semibold text-ink">
                  <MotionStatNumber value={item.predictedNeed} />
                </p>
              </div>
              <div className="rounded border border-border bg-canvas p-3">
                <p className="text-xs text-muted">Usable Stock</p>
                <p className="text-lg font-semibold text-ink">
                  <MotionStatNumber value={item.usableStock} />
                </p>
              </div>
              <div className="rounded border border-border bg-canvas p-3">
                <p className="text-xs text-muted">Expiring Waste</p>
                <p className="font-mono text-lg font-semibold tabular-nums text-ink">
                  {item.expiringWastedUnits}
                </p>
              </div>
              <div className="rounded border border-border bg-canvas p-3">
                <p className="text-xs text-muted">Reorder Qty</p>
                <p className="text-lg font-semibold text-ink">
                  <MotionStatNumber value={item.reorderQty} />
                </p>
              </div>
            </div>

            <BarDrawChart
              usableStock={item.usableStock}
              predictedNeed={item.predictedNeed}
              reorderQty={item.reorderQty}
            />

            <p className="text-sm text-ink">
              <span className="mr-1.5 rounded bg-info-bg px-1.5 py-0.5 text-xs font-medium text-info">
                Machine-generated, reviewed by clinician
              </span>
              {item.explanation}
            </p>

            {item.alternatives.length > 0 && (
              <div className="rounded border border-border bg-canvas p-3">
                <p className="mb-1 text-xs font-medium text-ink">
                  Affordable Options for {item.conditionTag}:
                </p>
                <ul className="space-y-1 text-xs text-muted">
                  {item.alternatives.map((alt) => (
                    <li key={alt.id}>
                      <strong>{alt.genericName} {alt.strength}</strong>: ₹{alt.unitPriceInr}/unit (saves ₹{alt.savingsPerUnitInr} vs ₹{alt.marketPriceInr} market)
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ))
      )}
    </div>
  );
}

export default function PharmacyForecastsPage() {
  return (
    <PortalShell expectedRole="pharmacist" title="30d Forecast">
      {() => <ForecastsContent />}
    </PortalShell>
  );
}
