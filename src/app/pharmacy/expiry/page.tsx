'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Icon } from '@/components/Icon';
import { AnimatedList } from '@/components/motion/AnimatedList';
import { PortalShell } from '@/components/PortalShell';
import { StatusBadge } from '@/components/StatusBadge';
import { useLivePolling } from '@/lib/hooks/useLivePolling';

interface ExpiringItem {
  id: string;
  pharmacyName: string;
  genericName: string;
  strength: string;
  batchNo: string;
  expiryDate: string;
  quantity: number;
  isExpired: boolean;
}

function ExpiryContent() {
  const [items, setItems] = useState<ExpiringItem[]>([]);
  const [days, setDays] = useState(60);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchExpiring = useCallback(async () => {
    try {
      const res = await fetch(`/api/v1/expiring?days=${days}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.message ?? 'Unable to load expiring stock');
        return;
      }
      setError(null);
      setItems((json.items ?? []) as ExpiringItem[]);
    } catch {
      setError('Network error loading expiring stock');
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void fetchExpiring();
    });
    return () => {
      active = false;
    };
  }, [fetchExpiring]);

  const { lastUpdatedLabel, intervalSeconds } = useLivePolling(fetchExpiring);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface p-5">
        <div>
          <h1 className="flex items-center gap-2 font-serif text-xl font-bold text-primary-dark">
            <Icon name="warn" size={20} className="text-status-warn" />
            <span>Expiry Tracker</span>
          </h1>
          <p className="text-sm text-muted">
            Batches expired or expiring within the selected window are excluded from FEFO usable demand-estimate stock.
            {lastUpdatedLabel && (
              <span className="ml-2 font-mono text-xs text-primary-dark tabular-nums">
                · Updated {lastUpdatedLabel} (updates every {intervalSeconds}s)
              </span>
            )}
          </p>
        </div>
        <select
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
          className="min-h-11 rounded-md border border-border bg-surface px-3 text-sm text-ink"
        >
          <option value={30}>Next 30 days</option>
          <option value={60}>Next 60 days</option>
          <option value={90}>Next 90 days</option>
        </select>
      </div>

      {error && (
        <div className="rounded-md border border-status-urgent/30 bg-status-urgent-bg p-4 text-sm text-status-urgent">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-lg border border-border bg-surface p-6 text-base text-muted">
          Checking batch expiry dates...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-border bg-surface p-6 text-base text-muted">
          No batches expiring within {days} days.
        </div>
      ) : (
        <AnimatedList className="space-y-3">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface p-4"
            >
              <div>
                <h2 className="font-serif text-base font-medium text-ink">
                  {item.genericName} {item.strength}{' '}
                  <span className="font-mono text-xs text-muted">(Batch {item.batchNo})</span>
                </h2>
                <p className="font-mono text-sm tabular-nums text-muted">
                  Expiry: {item.expiryDate} · Quantity: {item.quantity} units
                </p>
              </div>
              <StatusBadge
                tone={item.isExpired ? 'urgent' : 'warn'}
                label={item.isExpired ? 'Expired' : 'Expiring Soon'}
              />
            </div>
          ))}
        </AnimatedList>
      )}
    </div>
  );
}

export default function PharmacyExpiryPage() {
  return (
    <PortalShell expectedRole="pharmacist" title="Expiry">
      {() => <ExpiryContent />}
    </PortalShell>
  );
}
