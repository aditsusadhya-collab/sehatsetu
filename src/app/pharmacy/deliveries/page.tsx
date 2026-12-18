'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Icon } from '@/components/Icon';
import { AnimatedList } from '@/components/motion/AnimatedList';
import { Stepper } from '@/components/motion/Stepper';
import { PortalShell } from '@/components/PortalShell';
import { StatusBadge } from '@/components/StatusBadge';
import { useLivePolling } from '@/lib/hooks/useLivePolling';

interface DeliveryItem {
  id: string;
  patientCode?: string;
  pharmacyName?: string;
  prescriptionId: string;
  status: 'requested' | 'packed' | 'dispatched' | 'delivered' | 'cancelled';
  createdAt: string;
}

function DeliveriesContent() {
  const [items, setItems] = useState<DeliveryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const fetchDeliveries = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/delivery-requests?limit=30', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.message ?? 'Unable to load delivery requests');
        return;
      }
      setError(null);
      setItems((json.items ?? []) as DeliveryItem[]);
    } catch {
      setError('Network error loading deliveries');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void fetchDeliveries();
    });
    return () => {
      active = false;
    };
  }, [fetchDeliveries]);

  const { lastUpdatedLabel, intervalSeconds, markUpdated } = useLivePolling(fetchDeliveries);

  async function loadDeliveries() {
    setLoading(true);
    setError(null);
    await fetchDeliveries();
    markUpdated();
  }

  async function updateStatus(id: string, status: DeliveryItem['status']) {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/v1/delivery-requests/${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: JSON.stringify({ status }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.message ?? 'Unable to update delivery');
        return;
      }
      await loadDeliveries();
    } catch {
      setError('Network error updating delivery');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface p-5">
        <div>
          <h1 className="flex items-center gap-2 font-serif text-xl font-bold text-primary-dark">
            <Icon name="truck" size={20} />
            <span>Medicine Delivery Requests</span>
          </h1>
          <p className="text-sm text-muted">
            Pack and dispatch village medicine deliveries. Patient clinical diagnoses remain hidden.
            {lastUpdatedLabel && (
              <span className="ml-2 font-mono text-xs text-primary-dark tabular-nums">
                · Updated {lastUpdatedLabel} (updates every {intervalSeconds}s)
              </span>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={loadDeliveries}
          className="min-h-11 rounded-md border border-border bg-surface px-4 text-sm text-ink"
        >
          Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-md border border-status-urgent/30 bg-status-urgent-bg p-4 text-sm text-status-urgent">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-lg border border-border bg-surface p-6 text-base text-muted">
          Loading delivery requests...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-border bg-surface p-6 text-base text-muted">
          No delivery requests yet.
        </div>
      ) : (
        <AnimatedList className="space-y-4">
          {items.map((d) => (
            <div key={d.id} className="rounded-md border border-border bg-surface p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-serif text-base font-medium text-ink">
                    Order for {d.patientCode ?? 'Patient'}
                  </h2>
                  <p className="font-mono text-xs tabular-nums text-muted">
                    Ref: {d.prescriptionId.slice(0, 8)} · Requested {new Date(d.createdAt).toLocaleString()}
                  </p>
                </div>
                <StatusBadge
                  tone={d.status === 'delivered' ? 'ok' : d.status === 'cancelled' ? 'urgent' : 'warn'}
                  label={d.status}
                />
              </div>

              <Stepper
                steps={[
                  { key: 'requested', label: 'Requested' },
                  { key: 'packed', label: 'Packed' },
                  { key: 'dispatched', label: 'Dispatched' },
                  { key: 'delivered', label: 'Delivered' },
                ]}
                currentKey={d.status}
                terminalStatus={d.status === 'cancelled' ? 'cancelled' : null}
                ariaLabel={`Delivery status for ${d.patientCode ?? 'patient'}`}
              />

              {d.status !== 'delivered' && d.status !== 'cancelled' && (
                <div className="flex flex-wrap gap-2">
                  {d.status === 'requested' && (
                    <button
                      type="button"
                      disabled={busyId === d.id}
                      onClick={() => updateStatus(d.id, 'packed')}
                      className="min-h-11 rounded bg-primary px-4 text-sm font-medium text-white hover:bg-primary-dark"
                    >
                      Mark Packed
                    </button>
                  )}
                  {d.status === 'packed' && (
                    <button
                      type="button"
                      disabled={busyId === d.id}
                      onClick={() => updateStatus(d.id, 'dispatched')}
                      className="min-h-11 rounded bg-primary px-4 text-sm font-medium text-white hover:bg-primary-dark"
                    >
                      Mark Dispatched
                    </button>
                  )}
                  {d.status === 'dispatched' && (
                    <button
                      type="button"
                      disabled={busyId === d.id}
                      onClick={() => updateStatus(d.id, 'delivered')}
                      className="min-h-11 rounded bg-primary px-4 text-sm font-medium text-white hover:bg-primary-dark"
                    >
                      Mark Delivered
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </AnimatedList>
      )}
    </div>
  );
}

export default function PharmacyDeliveriesPage() {
  return (
    <PortalShell expectedRole="pharmacist" title="Deliveries">
      {() => <DeliveriesContent />}
    </PortalShell>
  );
}
