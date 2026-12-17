import {
  DEMO_ACCOUNTS,
  deterministicDemoUuid,
} from '@/lib/demo-accounts';

export interface RelativeWindowDates {
  todayIso: string;
  daysAgoIso: (days: number) => string;
  daysAheadIso: (days: number) => string;
  hoursAgoTimestamp: (hours: number) => string;
  daysAgoTimestamp: (days: number) => string;
  daysAheadTimestamp: (days: number) => string;
}

export function createRelativeWindowDates(nowMs: number = Date.now()): RelativeWindowDates {
  const formatDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const formatTs = (ms: number) => new Date(ms).toISOString();
  const dayMs = 24 * 60 * 60 * 1000;
  const hourMs = 60 * 60 * 1000;

  return {
    todayIso: formatDate(nowMs),
    daysAgoIso: (days: number) => formatDate(nowMs - days * dayMs),
    daysAheadIso: (days: number) => formatDate(nowMs + days * dayMs),
    hoursAgoTimestamp: (hours: number) => formatTs(nowMs - hours * hourMs),
    daysAgoTimestamp: (days: number) => formatTs(nowMs - days * dayMs),
    daysAheadTimestamp: (days: number) => formatTs(nowMs + days * dayMs),
  };
}

export function hasConfirmDemoDbFlag(argv: readonly string[]): boolean {
  return argv.includes('--confirm-demo-db');
}

export function extractTargetProjectHost(supabaseUrl: string): string {
  const parsed = new URL(supabaseUrl);
  return parsed.host;
}

export interface DemoBatchSeedSpec {
  id: string;
  pharmacySectorCode: 'S-6' | 'S-5';
  genericName: string;
  batchNo: string;
  expiryDate: string;
  quantity: number;
}

export function buildDemoPharmacyBatches(nowMs: number = Date.now()): DemoBatchSeedSpec[] {
  const d = createRelativeWindowDates(nowMs);
  return [
    // Rampur Gram Pharmacy (S-6): near-expiry + low-stock + healthy stock
    {
      id: deterministicDemoUuid('batch-rampur-aml-near-exp'),
      pharmacySectorCode: 'S-6',
      genericName: 'Amlodipine',
      batchNo: 'DEMO-RMP-AML-EXP12',
      expiryDate: d.daysAheadIso(12),
      quantity: 35,
    },
    {
      id: deterministicDemoUuid('batch-rampur-azith-low'),
      pharmacySectorCode: 'S-6',
      genericName: 'Azithromycin',
      batchNo: 'DEMO-RMP-AZM-LOW',
      expiryDate: d.daysAheadIso(140),
      quantity: 5, // Low-stock demo item
    },
    {
      id: deterministicDemoUuid('batch-rampur-met-ok'),
      pharmacySectorCode: 'S-6',
      genericName: 'Metformin',
      batchNo: 'DEMO-RMP-MET-01',
      expiryDate: d.daysAheadIso(180),
      quantity: 160,
    },
    {
      id: deterministicDemoUuid('batch-rampur-pcm-ok'),
      pharmacySectorCode: 'S-6',
      genericName: 'Paracetamol',
      batchNo: 'DEMO-RMP-PCM-01',
      expiryDate: d.daysAheadIso(210),
      quantity: 220,
    },
    {
      id: deterministicDemoUuid('batch-rampur-telm-ok'),
      pharmacySectorCode: 'S-6',
      genericName: 'Telmisartan',
      batchNo: 'DEMO-RMP-TEL-01',
      expiryDate: d.daysAheadIso(160),
      quantity: 90,
    },
    // Devipur Gram Pharmacy (S-5): near-expiry + low-stock + healthy stock
    {
      id: deterministicDemoUuid('batch-devipur-ors-near-exp'),
      pharmacySectorCode: 'S-5',
      genericName: 'Oral Rehydration Salts',
      batchNo: 'DEMO-DVP-ORS-EXP10',
      expiryDate: d.daysAheadIso(10),
      quantity: 24,
    },
    {
      id: deterministicDemoUuid('batch-devipur-glim-low'),
      pharmacySectorCode: 'S-5',
      genericName: 'Glimepiride',
      batchNo: 'DEMO-DVP-GLM-LOW',
      expiryDate: d.daysAheadIso(120),
      quantity: 4, // Low-stock demo item
    },
    {
      id: deterministicDemoUuid('batch-devipur-metsr-ok'),
      pharmacySectorCode: 'S-5',
      genericName: 'Metformin SR',
      batchNo: 'DEMO-DVP-MSR-01',
      expiryDate: d.daysAheadIso(190),
      quantity: 110,
    },
    {
      id: deterministicDemoUuid('batch-devipur-pcm-ok'),
      pharmacySectorCode: 'S-5',
      genericName: 'Paracetamol',
      batchNo: 'DEMO-DVP-PCM-01',
      expiryDate: d.daysAheadIso(200),
      quantity: 150,
    },
  ];
}

export function buildDemoClinicalSummary(nowMs: number = Date.now()) {
  const d = createRelativeWindowDates(nowMs);
  const demoPatients = DEMO_ACCOUNTS.filter((a) => a.role === 'patient');

  return {
    generatedDate: d.todayIso,
    visitWindowStart: d.daysAgoIso(15),
    nextCycleDate: d.daysAheadIso(15),
    patients: demoPatients.map((p) => ({
      accountKey: p.accountKey,
      patientId: p.deterministicPatientId!,
      patientCode: p.patientCode!,
      email: p.email,
      qrSeed: p.deterministicQrSeed!,
    })),
    recordIds: {
      meenaUrgentBpVital: deterministicDemoUuid('vital-meena-bp-urgent'),
      meenaUrgentAlert: deterministicDemoUuid('alert-meena-bp-urgent'),
      meenaOverdueReferral: deterministicDemoUuid('referral-meena-cardiology'),
      rameshUrgentGlucoseVital: deterministicDemoUuid('vital-ramesh-glucose-urgent'),
      rameshUrgentAlert: deterministicDemoUuid('alert-ramesh-glucose-urgent'),
      adreeshaLowBpThreshold: deterministicDemoUuid('thresh-adreesha-bp-sys'),
      adreeshaUrgentBpVital: deterministicDemoUuid('vital-adreesha-bp-7-urgent'),
      adreeshaUrgentAlert: deterministicDemoUuid('alert-adreesha-bp-low-urgent'),
      adreeshaPsychiatryReferral: deterministicDemoUuid('referral-adreesha-psychiatry-booked'),
      adreeshaCheckinRecent: deterministicDemoUuid('checkin-adreesha-5-today'),
      gopalBookedReferral: deterministicDemoUuid('referral-gopal-cardiology-booked'),
      fatimaDeliveryRequest: deterministicDemoUuid('delivery-fatima-inprogress'),
    },
  };
}
