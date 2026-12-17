import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push: vi.fn() }),
}));

import LandingPage from '@/app/page';
import { LandingPageClient } from '@/components/LandingPageClient';
import { MotionProvider } from '@/components/motion/MotionProvider';
import { getStatStartValue } from '@/components/motion/LazyMotionWrappers';
import { fetchVillageMapWithFallback, VillageClusterMap } from '@/components/VillageClusterMap';
import {
  DEMO_CONDITION_COUNT,
  DEMO_SECTOR_COUNT,
  DEMO_VILLAGE_SECTORS,
  STATIC_FALLBACK_VILLAGE_MAP,
  VISIT_CYCLE_DAYS,
} from '@/lib/demo-catalog';

describe('Landing page SSR counters and map fallback (T15)', () => {
  it('renders real counters and all 6 sector names in server HTML with zero "0" counters', () => {
    const html = renderToStaticMarkup(
      <MotionProvider>
        <LandingPage />
      </MotionProvider>
    );

    expect(DEMO_SECTOR_COUNT).toBe(6);
    expect(VISIT_CYCLE_DAYS).toBe(15);
    expect(DEMO_CONDITION_COUNT).toBe(5);

    expect(html).toContain('>6<');
    expect(html).toContain('>15d<');
    expect(html).toContain('>5<');
    expect(html).toContain('>15 min target<');

    expect(html).not.toContain('>0<');
    expect(html).not.toContain('>0d<');
    expect(html).not.toContain('>0 min target<');
    expect(html).not.toContain('Loading village cluster map');

    for (const sector of DEMO_VILLAGE_SECTORS) {
      expect(html).toContain(sector.name);
    }
  });

  it('derives escalation target dynamically and renders Hindi schematic map on SSR', () => {
    const customHtml = renderToStaticMarkup(
      <MotionProvider>
        <LandingPageClient escalationMinutes={2} />
      </MotionProvider>
    );
    expect(customHtml).toContain('>2 min target<');

    const hiMapHtml = renderToStaticMarkup(<VillageClusterMap lang="hi" />);
    expect(hiMapHtml).toContain('गाँव क्लस्टर योजना मानचित्र');
    for (const sector of DEMO_VILLAGE_SECTORS) {
      expect(hiMapHtml).toContain(sector.name);
    }
  });

  it('starts animated count-ups from >= 90% and never from 0', () => {
    expect(getStatStartValue(6)).toBe(5);
    expect(getStatStartValue(15)).toBe(13);
    expect(getStatStartValue(5)).toBe(4);
    expect(getStatStartValue(1)).toBe(1);
  });

  it('returns the 6-sector static fallback and sets detailsUnavailable when map API fails or errors', async () => {
    const serverErrorResult = await fetchVillageMapWithFallback(
      vi.fn(async () => new Response('{}', { status: 500 }))
    );
    expect(serverErrorResult.detailsUnavailable).toBe(true);
    expect(serverErrorResult.items).toEqual(STATIC_FALLBACK_VILLAGE_MAP);

    const networkErrorResult = await fetchVillageMapWithFallback(
      vi.fn(async () => {
        throw new Error('Network failure');
      })
    );
    expect(networkErrorResult.detailsUnavailable).toBe(true);
    expect(networkErrorResult.items).toHaveLength(6);
  });
});
