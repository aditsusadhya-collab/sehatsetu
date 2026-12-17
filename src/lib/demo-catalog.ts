export interface DemoVillageSector {
  sectorCode: string;
  name: string;
  district: string;
  state: string;
}

export const VISIT_CYCLE_DAYS = 15;

export const DEMO_KEY_CONDITIONS = [
  'Type 2 Diabetes',
  'Hypertension',
  'Fever / Pain',
  'Diarrhoea / Dehydration',
  'Bacterial Infection',
] as const;

export const DEMO_VILLAGE_SECTORS: readonly DemoVillageSector[] = [
  { sectorCode: 'S-1', name: 'Sector 1 — Kishanpur', district: 'Cluster North', state: 'Demo Region' },
  { sectorCode: 'S-2', name: 'Sector 2 — Nandgaon', district: 'Cluster North', state: 'Demo Region' },
  { sectorCode: 'S-3', name: 'Sector 3 — Suryapur', district: 'Cluster Central', state: 'Demo Region' },
  { sectorCode: 'S-4', name: 'Sector 4 — Chandanpur', district: 'Cluster East', state: 'Demo Region' },
  { sectorCode: 'S-5', name: 'Sector 5 — Devgram', district: 'Cluster South', state: 'Demo Region' },
  { sectorCode: 'S-6', name: 'Sector 6 — Rampur', district: 'Cluster West', state: 'Demo Region' },
] as const;

export const DEMO_SECTOR_COUNT = DEMO_VILLAGE_SECTORS.length;
export const DEMO_CONDITION_COUNT = DEMO_KEY_CONDITIONS.length;

export interface StaticVillageMapFallbackItem {
  id: string;
  sectorCode: string;
  name: string;
  district: string;
  state: string;
  pharmacyName: string | null;
  nextVisitDate: string | null;
}

export const STATIC_FALLBACK_VILLAGE_MAP: StaticVillageMapFallbackItem[] = DEMO_VILLAGE_SECTORS.map(
  (s) => ({
    id: `fallback-${s.sectorCode.toLowerCase()}`,
    sectorCode: s.sectorCode,
    name: s.name,
    district: s.district,
    state: s.state,
    pharmacyName: null,
    nextVisitDate: null,
  })
);
