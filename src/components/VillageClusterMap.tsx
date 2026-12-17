'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import type { Language } from '@/types/database';
import { STATIC_FALLBACK_VILLAGE_MAP } from '@/lib/demo-catalog';
import { Icon } from '@/components/Icon';
import { StatusBadge } from '@/components/StatusBadge';

export interface VillageMapItem {
  id: string;
  sectorCode: string;
  name: string;
  district: string;
  state: string;
  pharmacyName: string | null;
  nextVisitDate: string | null;
}

const SECTOR_BOXES = [
  { x: 20, y: 20, w: 170, h: 95 },
  { x: 215, y: 20, w: 170, h: 95 },
  { x: 410, y: 20, w: 170, h: 95 },
  { x: 20, y: 155, w: 170, h: 95 },
  { x: 215, y: 155, w: 170, h: 95 },
  { x: 410, y: 155, w: 170, h: 95 },
];

export const MAP_FETCH_TIMEOUT_MS = 6000;

export async function fetchVillageMapWithFallback(
  fetcher: typeof fetch = fetch,
  timeoutMs: number = MAP_FETCH_TIMEOUT_MS
): Promise<{ items: VillageMapItem[]; detailsUnavailable: boolean }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetcher('/api/v1/villages/map', {
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) {
      return { items: STATIC_FALLBACK_VILLAGE_MAP, detailsUnavailable: true };
    }
    const data = (await res.json()) as { items?: VillageMapItem[] };
    const liveItems = (data.items ?? []).slice(0, 6);
    if (liveItems.length === 0) {
      return { items: STATIC_FALLBACK_VILLAGE_MAP, detailsUnavailable: false };
    }
    return { items: liveItems, detailsUnavailable: false };
  } catch {
    return { items: STATIC_FALLBACK_VILLAGE_MAP, detailsUnavailable: true };
  } finally {
    clearTimeout(timer);
  }
}

export function VillageClusterMap({ lang }: { lang: Language }) {
  const [villages, setVillages] = useState<VillageMapItem[]>(STATIC_FALLBACK_VILLAGE_MAP);
  const [selectedId, setSelectedId] = useState<string | null>(
    STATIC_FALLBACK_VILLAGE_MAP[0]?.id ?? null
  );
  const [detailsUnavailable, setDetailsUnavailable] = useState(false);

  const loadMapDetails = useCallback(async () => {
    const result = await fetchVillageMapWithFallback();
    setVillages(result.items);
    setDetailsUnavailable(result.detailsUnavailable);
    if (result.items.length > 0) {
      setSelectedId((prev) =>
        result.items.some((v) => v.id === prev) ? prev : result.items[0]!.id
      );
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadMapDetails();
    });
    return () => {
      active = false;
    };
  }, [loadMapDetails]);

  const selected = villages.find((v) => v.id === selectedId) ?? villages[0] ?? null;
  const isFallbackSector = !selected || selected.id.startsWith('fallback-');

  return (
    <section className="rounded-md border border-border bg-surface p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div>
          <h2 className="flex items-center gap-2 font-serif text-xl font-semibold text-primary-dark">
            <Icon name="pin" size={20} />
            <span>
              {lang === 'hi'
                ? 'गाँव क्लस्टर योजना मानचित्र (6 डेमो सेक्टर)'
                : 'Village Cluster Schematic Map (6 Demo Sectors)'}
            </span>
          </h2>
          <p className="text-sm text-muted">
            {lang === 'hi'
              ? 'स्थिर डेमो सेक्टर नक्शा (बिना बाहरी सैटेलाइट टाइल) — हर 15 दिन डॉक्टर दौरा और फार्मेसी कवरेज देखने के लिए सेक्टर चुनें।'
              : 'Static schematic grid (no external satellite tiles) — select a sector to view its 15-day doctor camp and pharmacy status.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {detailsUnavailable && (
            <span className="inline-flex items-center gap-2 rounded border border-status-warn/40 bg-status-warn-bg px-2.5 py-1 text-xs font-medium text-status-warn">
              <span>{lang === 'hi' ? 'लाइव विवरण अनुपलब्ध' : 'Details unavailable'}</span>
              <button
                type="button"
                onClick={() => void loadMapDetails()}
                className="underline hover:text-ink"
              >
                {lang === 'hi' ? 'पुनः प्रयास करें' : 'Retry'}
              </button>
            </span>
          )}
          <StatusBadge tone="neutral" label={lang === 'hi' ? 'डेमो क्षेत्र' : 'Demo Region'} />
        </div>
      </div>

      <div className="grid min-h-[290px] grid-cols-1 gap-4 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <svg
            viewBox="0 0 600 270"
            role="img"
            aria-label="Schematic map of 6 rural village sectors connected to Primary Health Centre"
            className="w-full rounded border border-border bg-canvas"
          >
            {/* Warm schematic connecting road lines */}
            <line x1="105" y1="115" x2="105" y2="155" stroke="#8F866F" strokeWidth="3" strokeDasharray="5 4" />
            <line x1="300" y1="115" x2="300" y2="155" stroke="#8F866F" strokeWidth="3" strokeDasharray="5 4" />
            <line x1="495" y1="115" x2="495" y2="155" stroke="#8F866F" strokeWidth="3" strokeDasharray="5 4" />
            <line x1="190" y1="67" x2="410" y2="67" stroke="#8F866F" strokeWidth="3" />
            <line x1="190" y1="202" x2="410" y2="202" stroke="#8F866F" strokeWidth="3" />

            {/* Central PHC Hub indicator */}
            <rect x="242" y="121" width="116" height="28" rx="4" fill="#3C4818" />
            <text x="300" y="139" textAnchor="middle" fill="#FFFFFF" fontSize="11" fontWeight="600">
              {lang === 'hi' ? '15-दिनी PHC केंद्र' : '15-Day PHC Hub'}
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
                    rx="5"
                    fill={isSelected ? '#EBF0DA' : '#FFFFFF'}
                    stroke={isSelected ? '#4F5E22' : '#E1DAC4'}
                    strokeWidth={isSelected ? '2.5' : '1.5'}
                  />
                  <text x={box.x + 12} y={box.y + 24} fill="#3C4818" fontSize="11" fontWeight="600">
                    {v.sectorCode} · {v.district}
                  </text>
                  <text x={box.x + 12} y={box.y + 46} fill="#26231B" fontSize="13" fontWeight="600">
                    {v.name.slice(0, 22)}
                  </text>
                  <text x={box.x + 12} y={box.y + 68} fill="#625B4A" fontSize="11">
                    {v.pharmacyName
                      ? lang === 'hi'
                        ? 'फ़ार्मेसी: उपलब्ध'
                        : 'Pharmacy: Available'
                      : lang === 'hi'
                      ? 'फ़ार्मेसी: साझा केंद्र'
                      : 'Pharmacy: Shared Hub'}
                  </text>
                  <text
                    x={box.x + 12}
                    y={box.y + 84}
                    fill={v.nextVisitDate ? '#2E6120' : '#625B4A'}
                    fontSize="11"
                  >
                    {v.nextVisitDate
                      ? `${lang === 'hi' ? 'अगला दौरा:' : 'Next Visit:'} ${v.nextVisitDate}`
                      : lang === 'hi'
                      ? '15-दिवसीय शिविर चक्र'
                      : '15-day camp cycle'}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {selected && (
          <div className="flex flex-col justify-between rounded border border-border bg-canvas p-4 lg:col-span-2">
            <div className="space-y-2.5">
              <p className="font-mono text-xs font-medium uppercase tracking-wide text-primary-dark">
                {selected.sectorCode} · {selected.district}
              </p>
              <h3 className="font-serif text-lg font-semibold text-ink">{selected.name}</h3>
              <dl className="space-y-2 border-t border-border pt-2.5 text-sm">
                <div>
                  <dt className="text-xs text-muted">{lang === 'hi' ? 'फार्मेसी' : 'Pharmacy'}</dt>
                  <dd className="font-medium text-ink">
                    {selected.pharmacyName ??
                      (lang === 'hi' ? 'साझा क्लस्टर फार्मेसी' : 'Shared Cluster Pharmacy')}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">
                    {lang === 'hi' ? 'अगला डॉक्टर दौरा' : 'Next Doctor Visit'}
                  </dt>
                  <dd className="font-mono font-medium tabular-nums text-status-ok">
                    {selected.nextVisitDate ??
                      (lang === 'hi' ? 'नियमित 15-दिवसीय सत्र' : 'Scheduled 15-day cycle')}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="mt-4 flex flex-col gap-2">
              <Link
                href={
                  isFallbackSector
                    ? '/register'
                    : `/register?villageId=${encodeURIComponent(selected.id)}`
                }
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-dark"
              >
                <span>
                  {lang === 'hi' ? 'इस सेक्टर में पंजीकरण करें' : 'Register in This Sector'}
                </span>
                <Icon name="arrowRight" size={16} />
              </Link>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
