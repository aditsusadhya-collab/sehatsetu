'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { PortalShell } from '@/components/PortalShell';
import { StatusBadge } from '@/components/StatusBadge';

interface PharmacyOption {
  id: string;
  name: string;
}

interface MedicineOption {
  id: string;
  genericName: string;
  strength: string;
  form: string;
  conditionTag: string | null;
  unitPriceInr: number;
  marketPriceInr: number;
}

interface BatchItem {
  id: string;
  pharmacyName: string;
  genericName: string;
  strength: string;
  form: string;
  conditionTag: string | null;
  unitPriceInr: number;
  marketPriceInr: number;
  batchNo: string;
  expiryDate: string;
  quantity: number;
}

function PharmacyInventoryContent() {
  const [pharmacies, setPharmacies] = useState<PharmacyOption[]>([]);
  const [medicines, setMedicines] = useState<MedicineOption[]>([]);
  const [batches, setBatches] = useState<BatchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Receive batch form
  const [pharmacyId, setPharmacyId] = useState('');
  const [medicineId, setMedicineId] = useState('');
  const [batchNo, setBatchNo] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [quantity, setQuantity] = useState('50');
  const [receiving, setReceiving] = useState(false);

  // Dispense inputs per batch
  const [dispenseQty, setDispenseQty] = useState<Record<string, string>>({});
  const [dispensingId, setDispensingId] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    try {
      const [bRes, mRes] = await Promise.all([
        fetch('/api/v1/batches?limit=50', { cache: 'no-store' }),
        fetch('/api/v1/medicines?limit=100', { cache: 'no-store' }),
      ]);
      const [bJson, mJson] = await Promise.all([bRes.json(), mRes.json()]);
      if (!bRes.ok || !mRes.ok) {
        setError(bJson?.message ?? 'Unable to load pharmacy inventory');
        return;
      }
      const phs = (bJson.pharmacies ?? []) as PharmacyOption[];
      const meds = (mJson.items ?? []) as MedicineOption[];
      setError(null);
      setPharmacies(phs);
      setMedicines(meds);
      setBatches((bJson.items ?? []) as BatchItem[]);
      if (phs.length > 0) setPharmacyId((prev) => prev || phs[0]!.id);
      if (meds.length > 0) setMedicineId((prev) => prev || meds[0]!.id);
    } catch {
      setError('Network error loading pharmacy inventory');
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

  async function handleReceiveBatch(e: React.FormEvent) {
    e.preventDefault();
    setReceiving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch('/api/v1/batches', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: JSON.stringify({
          pharmacyId,
          medicineId,
          batchNo,
          expiryDate,
          quantity: Number(quantity),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.message ?? 'Unable to receive batch');
        return;
      }
      setBatchNo('');
      setExpiryDate('');
      setSuccess(`Received batch ${json.batchNo} (${json.quantity} units).`);
      await loadData();
    } catch {
      setError('Network error receiving batch');
    } finally {
      setReceiving(false);
    }
  }

  async function handleDispense(batchId: string) {
    const qty = Number(dispenseQty[batchId] ?? 1);
    if (!Number.isFinite(qty) || qty <= 0) {
      setError('Enter a positive quantity to dispense');
      return;
    }
    setDispensingId(batchId);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch('/api/v1/dispense', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: JSON.stringify({ batchId, quantity: qty }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.message ?? 'Unable to dispense stock');
        return;
      }
      setSuccess(`Dispensed ${qty} units. Remaining batch stock: ${json.remainingQuantity}.`);
      await loadData();
    } catch {
      setError('Network error dispensing stock');
    } finally {
      setDispensingId(null);
    }
  }

  const todayIso = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-border bg-surface p-5">
        <h1 className="text-xl font-semibold text-ink">Pharmacy Inventory & Dispensing</h1>
        <p className="mt-1 text-sm text-muted">
          Receive batches, dispense non-expired stock, and compare Jan Aushadhi generic pricing. Clinical records are restricted.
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

      <form onSubmit={handleReceiveBatch} className="space-y-4 rounded-lg border border-border bg-surface p-5">
        <h2 className="text-lg font-medium text-ink">Receive Stock Batch</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="ph-select" className="mb-1 block text-sm font-medium text-ink">
              Pharmacy
            </label>
            <select
              id="ph-select"
              required
              value={pharmacyId}
              onChange={(e) => setPharmacyId(e.target.value)}
              className="min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
            >
              {pharmacies.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="med-select" className="mb-1 block text-sm font-medium text-ink">
              Medicine (Jan Aushadhi vs Market)
            </label>
            <select
              id="med-select"
              required
              value={medicineId}
              onChange={(e) => setMedicineId(e.target.value)}
              className="min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
            >
              {medicines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.genericName} {m.strength} ({m.conditionTag ?? 'General'}) — ₹{m.unitPriceInr} vs ₹{m.marketPriceInr}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="batch-no" className="mb-1 block text-sm font-medium text-ink">
              Batch Number
            </label>
            <input
              id="batch-no"
              type="text"
              required
              value={batchNo}
              onChange={(e) => setBatchNo(e.target.value)}
              placeholder="e.g. JA-2026-01"
              className="min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
            />
          </div>
          <div>
            <label htmlFor="expiry-date" className="mb-1 block text-sm font-medium text-ink">
              Expiry Date
            </label>
            <input
              id="expiry-date"
              type="date"
              required
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
              className="min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
            />
          </div>
          <div>
            <label htmlFor="batch-qty" className="mb-1 block text-sm font-medium text-ink">
              Quantity (units)
            </label>
            <input
              id="batch-qty"
              type="number"
              min={1}
              required
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={receiving || pharmacies.length === 0}
          className="min-h-11 rounded-md bg-primary px-5 text-sm font-medium text-white disabled:opacity-60"
        >
          {receiving ? 'Saving Batch...' : 'Receive Batch'}
        </button>
      </form>

      <div className="space-y-3">
        <h2 className="text-lg font-semibold text-ink">Current Stock Batches</h2>
        {loading ? (
          <div className="rounded-lg border border-border bg-surface p-6 text-base text-muted">
            Loading inventory...
          </div>
        ) : batches.length === 0 ? (
          <div className="rounded-lg border border-border bg-surface p-6 text-base text-muted">
            No batches in stock yet. Receive a batch above.
          </div>
        ) : (
          batches.map((b) => {
            const expired = b.expiryDate < todayIso;
            return (
              <div key={b.id} className="rounded-lg border border-border bg-surface p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-medium text-ink">
                      {b.genericName} {b.strength} ({b.form})
                    </h3>
                    <p className="text-sm text-muted">
                      Batch: {b.batchNo} · Expiry: {b.expiryDate} · Price: ₹{b.unitPriceInr}/unit (Market ₹{b.marketPriceInr})
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge
                      tone={expired ? 'urgent' : b.quantity === 0 ? 'warn' : 'ok'}
                      label={expired ? 'Expired' : `${b.quantity} units`}
                    />
                  </div>
                </div>

                {!expired && b.quantity > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      max={b.quantity}
                      value={dispenseQty[b.id] ?? '1'}
                      onChange={(e) =>
                        setDispenseQty((prev) => ({ ...prev, [b.id]: e.target.value }))
                      }
                      aria-label="Dispense quantity"
                      className="min-h-11 w-24 rounded-md border border-border bg-surface px-3 text-sm text-ink"
                    />
                    <button
                      type="button"
                      disabled={dispensingId === b.id}
                      onClick={() => handleDispense(b.id)}
                      className="min-h-11 rounded-md border border-border bg-canvas px-4 text-sm font-medium text-ink disabled:opacity-60"
                    >
                      {dispensingId === b.id ? 'Dispensing...' : 'Dispense Units'}
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export default function PharmacyPortalPage() {
  return (
    <PortalShell expectedRole="pharmacist" title="Pharmacy Inventory">
      {() => <PharmacyInventoryContent />}
    </PortalShell>
  );
}
