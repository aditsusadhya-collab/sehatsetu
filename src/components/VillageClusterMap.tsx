'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import type { Language } from '@/types/database';
import { StatusBadge } from '@/components/StatusBadge';

interface VillageMapNode {
  id: string;
  sectorCode: string;
  name: string;
  district: string;
  state: string;
  pharmacyName: string | null;
  nextVisitDate: string | null;
}

// Hardcoded offline schematic coordinates for up to 6 village sectors (no satellite tiles)
const SECTOR_BOXES = [
  { x: 20, y: 20, w: 170, h: 95 },
  { x: 215, y: 20, w: 170, h: 95 },
  { x: 410, y: 20, w: 170, h: 95 },
  { x: 20, y: 155, w: 170, h: 95 },
  { x: 215, y: 155, w: 170, h: 95 },
  { x: 410, y: 155, w: 170, h: 95 },
] as const;

export function VillageClusterMap({ lang }: { lang: Language }) {
  const [villages, setVillages] = useState<VillageMapNode[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadMap = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/v1/villages/map', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.message ?? 'Unable to load village cluster map');
        return;
      }
      const items = (json.items ?? []).slice(0, 6) as VillageMapNode[];
      setVillages(items);
      if (items.length > 0) {
        setSelectedId((prev) => prev ?? items[0]!.id);
      }
    } catch {
      setError('Unable to reach server for village directory');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMap();
  }, [loadMap]);

  const selected = villages.find((v) => v.id === selectedId) ?? villages[0] ?? null;

  return (
    <section className="rounded-lg border border-border bg-surface p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div>
          <h2 className="text-lg font-semibold text-primary-dark">
            {lang === 'hi'
              ? 'गाँव क्लस्टर मानचित्र (डेमो क्षेत्र)'
              : 'Village Cluster Schematic Map (Demo Sectors)'}
          </h2>
          <p className="text-sm text-muted">
            {lang === 'hi'
              ? 'बिना सैटेलाइट डेटा के ऑफलाइन-सुरक्षित 6 गाँव सेक्टर'
              : 'Offline-safe 6-village primary health cluster without external satellite dependencies'}
          </p>
        </div>
        <StatusBadge
          tone="neutral"
          label={lang === 'hi' ? `${villages.length} सेक्टर` : `${villages.length} Sectors`}
        />
      </div>

      {loading && (
        <p className="py-6 text-sm text-muted">
          {lang === 'hi' ? 'मानचित्र लोड हो रहा है...' : 'Loading village cluster map...'}
        </p>
      )}

      {!loading && error && (
        <div className="rounded-md border border-status-urgent/30 bg-status-urgent-bg p-4 text-sm text-status-urgent">
          {error}{' '}
          <button type="button" onClick={loadMap} className="font-medium underline">
            Retry
          </button>
        </div>
      )}

      {!loading && !error && villages.length === 0 && (
        <p className="py-4 text-sm text-muted">
          {lang === 'hi'
            ? 'कोई गाँव सेक्टर उपलब्ध नहीं है। सीड स्क्रिप्ट चलाएँ।'
            : 'No village sectors configured yet. Run the seed script to populate the 6 demo sectors.'}
        </p>
      )}

      {!loading && !error && villages.length > 0 && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
          <div className="lg:col-span-3">
            <svg
              viewBox="0 0 600 270"
              role="img"
              aria-label="Schematic map of 6 rural village sectors connected to Primary Health Centre"
              className="w-full rounded-md border border-border bg-canvas"
            >
              {/* Schematic connecting road lines */}
              <line x1="105" y1="115" x2="105" y2="155" stroke="#94A3B8" strokeWidth="3" strokeDasharray="5 4" />
              <line x1="300" y1="115" x2="300" y2="155" stroke="#94A3B8" strokeWidth="3" strokeDasharray="5 4" />
              <line x1="495" y1="115" x2="495" y2="155" stroke="#94A3B8" strokeWidth="3" strokeDasharray="5 4" />
              <line x1="190" y1="67" x2="410" y2="67" stroke="#94A3B8" strokeWidth="3" />
              <line x1="190" y1="202" x2="410" y2="202" stroke="#94A3B8" strokeWidth="3" />

              {/* Central PHC Hub indicator */}
              <rect x="242" y="121" width="116" height="28" rx="4" fill="#1E3A8A" />
              <text x="300" y="139" textAnchor="middle" fill="#FFFFFF" fontSize="11" fontWeight="600">
                15-Day PHC Hub
              </text>

              {villages.map((v, index) => {
                const box = SECTOR_BOXES[index]!;
                const isSelected = v.id === selected?.id;
                return (
                  <g
                    key={v.id}
                    onClick={() => setSelectedId(v.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedId(v.id);
                      }
                    }}
                    tabIndex={0}
                    role="button"
                    aria-pressed={isSelected}
                    className="cursor-pointer"
                  >
                    <rect
                      x={box.x}
                      y={box.y}
                      width={box.w}
                      height={box.h}
                      rx="6"
                      fill={isSelected ? '#E0F2FE' : '#FFFFFF'}
                      stroke={isSelected ? '#2563EB' : '#CBD5E1'}
                      strokeWidth={isSelected ? '2.5' : '1.5'}
                    />
                    <text x={box.x + 12} y={box.y + 24} fill="#1E3A8A" fontSize="11" fontWeight="600">
                      {v.sectorCode} · {v.district}
                    </text>
                    <text x={box.x + 12} y={box.y + 46} fill="#1F2937" fontSize="13" fontWeight="600">
                      {v.name.slice(0, 22)}
                    </text>
                    <text x={box.x + 12} y={box.y + 68} fill="#4B5563" fontSize="11">
                      {v.pharmacyName ? 'Pharmacy: Available' : 'Pharmacy: Shared Hub'}
                    </text>
                    <text x={box.x + 12} y={box.y + 84} fill={v.nextVisitDate ? '#15803D' : '#4B5563'} fontSize="11">
                      {v.nextVisitDate ? `Next Visit: ${v.nextVisitDate}` : '15-day camp cycle'}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {selected && (
            <div className="flex flex-col justify-between rounded-md border border-border bg-canvas p-4 lg:col-span-2">
              <div className="space-y-2">
                <span className="inline-block rounded bg-primary-dark px-2 py-0.5 text-xs font-medium text-white">
                  {selected.sectorCode}
                </span>
                <h3 className="text-lg font-semibold text-ink">{selected.name}</h3>
                <p className="text-sm text-muted">
                  {selected.district} · {selected.state}
                </p>
                <div className="space-y-1 border-t border-border pt-2 text-sm text-ink">
                  <p>
                    <strong>{lang === 'hi' ? 'फार्मेसी:' : 'Pharmacy:'}</strong>{' '}
                    {selected.pharmacyName ?? 'Assigned Hub'}
                  </p>
                  <p>
                    <strong>{lang === 'hi' ? 'अगला डॉक्टर दौरा:' : 'Next Doctor Visit:'}</strong>{' '}
                    {selected.nextVisitDate ?? 'Scheduled every 15 days'}
                  </p>
                </div>
              </div>

              <div className="mt-4 flex flex-col gap-2">
                <Link
                  href={`/register?villageId=${encodeURIComponent(selected.id)}`}
                  className="inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-white hover:bg-primary-dark"
                >
                  {lang === 'hi' ? 'इस गाँव में पंजीकरण करें' : 'Register in This Sector'}
                </Link>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
