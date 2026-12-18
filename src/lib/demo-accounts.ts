import crypto from 'node:crypto';
import type { UserRole } from '@/types/database';

export const DEMO_EMAIL_DOMAIN = '@sehatsafe.example';

export interface DemoAccountSpec {
  accountKey: string;
  role: UserRole;
  email: string;
  name: string;
  nameHi: string;
  divisionOrVillage: string;
  divisionOrVillageHi: string;
  speciality?: string;
  displayCode: string;
  patientCode?: string;
  sectorCodes: readonly string[];
  regNo?: string;
  phone: string;
  dob?: string;
  sex?: 'female' | 'male' | 'other';
  bloodGroup?: 'A+' | 'B+' | 'O+' | 'AB+';
  language: 'en' | 'hi';
  requiresMfa: boolean;
  redirectTo: string;
  deterministicPatientId?: string;
  deterministicQrSeed?: string;
}

export interface SafeDemoAccountCard {
  accountKey: string;
  role: UserRole;
  name: string;
  nameHi: string;
  divisionOrVillage: string;
  divisionOrVillageHi: string;
  displayCode: string;
  patientCode?: string;
}

/**
 * Generates a deterministic RFC 4122-shaped UUID from a fixed seed tag
 * so re-running npm run seed:demo never changes demo row IDs or QR tokens.
 */
export function deterministicDemoUuid(tag: string): string {
  const hash = crypto.createHash('sha256').update(`sehatsafe-demo-uuid:${tag}`).digest();
  const bytes = Buffer.from(hash.subarray(0, 16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export const DEMO_ACCOUNTS: readonly DemoAccountSpec[] = [
  // Admin (1)
  {
    accountKey: 'admin-demo',
    role: 'admin',
    email: 'admin.demo@sehatsafe.example',
    name: 'Admin Demo',
    nameHi: 'एडमिन डेमो',
    divisionOrVillage: 'Cluster Governance',
    divisionOrVillageHi: 'क्लस्टर प्रशासन',
    displayCode: 'ADM-001',
    sectorCodes: ['S-1', 'S-2', 'S-3', 'S-4', 'S-5', 'S-6'],
    phone: '+919000001001',
    language: 'en',
    requiresMfa: true,
    redirectTo: '/admin',
  },
  // Doctors (3)
  {
    accountKey: 'doctor-a',
    role: 'doctor',
    email: 'doctor.anil@sehatsafe.example',
    name: 'Dr. Anil Verma',
    nameHi: 'डॉ. अनिल वर्मा',
    speciality: 'General Medicine',
    displayCode: 'DR-GM-001',
    divisionOrVillage: 'General Medicine · Rampur & Kishanpur',
    divisionOrVillageHi: 'जनरल मेडिसिन · रामपुर व किशनपुर',
    sectorCodes: ['S-6', 'S-1'],
    regNo: 'UPMC-51001',
    phone: '+919000001002',
    language: 'en',
    requiresMfa: true,
    redirectTo: '/doctor/queue',
  },
  {
    accountKey: 'doctor-b',
    role: 'doctor',
    email: 'doctor.kavita@sehatsafe.example',
    name: 'Dr. Kavita Rao',
    nameHi: 'डॉ. कविता राव',
    speciality: 'Cardiology',
    displayCode: 'DR-CD-002',
    divisionOrVillage: 'Cardiology · Chandanpur & Suryapur',
    divisionOrVillageHi: 'कार्डियोलॉजी · चंदनपुर व सूर्यपुर',
    sectorCodes: ['S-4', 'S-3', 'S-6'],
    regNo: 'UPMC-51002',
    phone: '+919000001003',
    language: 'en',
    requiresMfa: true,
    redirectTo: '/doctor/queue',
  },
  {
    accountKey: 'doctor-c',
    role: 'doctor',
    email: 'doctor.imran@sehatsafe.example',
    name: 'Dr. Imran Sheikh',
    nameHi: 'डॉ. इमरान शेख़',
    speciality: 'Diabetology',
    displayCode: 'DR-DB-003',
    divisionOrVillage: 'Diabetology · Devipur & Rampur',
    divisionOrVillageHi: 'डायबिटोलॉजी · देवीपुर व रामपुर',
    sectorCodes: ['S-5', 'S-6'],
    regNo: 'UPMC-51003',
    phone: '+919000001004',
    language: 'en',
    requiresMfa: true,
    redirectTo: '/doctor/queue',
  },
  // Health Workers (2)
  {
    accountKey: 'hw-savita',
    role: 'health_worker',
    email: 'hw.savita@sehatsafe.example',
    name: 'Savita',
    nameHi: 'सविता',
    divisionOrVillage: 'Rampur sector',
    divisionOrVillageHi: 'रामपुर सेक्टर',
    displayCode: 'HW-RMP-001',
    sectorCodes: ['S-6', 'S-1', 'S-4'],
    regNo: 'ASHA-RMP-301',
    phone: '+919000001005',
    language: 'en',
    requiresMfa: false,
    redirectTo: '/health-worker/alerts',
  },
  {
    accountKey: 'hw-mohan',
    role: 'health_worker',
    email: 'hw.mohan@sehatsafe.example',
    name: 'Mohan',
    nameHi: 'मोहन',
    divisionOrVillage: 'Devipur sector',
    divisionOrVillageHi: 'देवीपुर सेक्टर',
    displayCode: 'HW-DVP-002',
    sectorCodes: ['S-5', 'S-3'],
    regNo: 'ASHA-DVP-302',
    phone: '+919000001006',
    language: 'en',
    requiresMfa: false,
    redirectTo: '/health-worker/alerts',
  },
  // Pharmacists (2)
  {
    accountKey: 'pharmacist-rampur',
    role: 'pharmacist',
    email: 'pharmacist.rampur@sehatsafe.example',
    name: 'Rampur Pharmacist',
    nameHi: 'रामपुर फ़ार्मासिस्ट',
    divisionOrVillage: 'Rampur Gram Pharmacy',
    divisionOrVillageHi: 'रामपुर ग्राम फ़ार्मेसी',
    displayCode: 'PH-RMP-001',
    sectorCodes: ['S-6'],
    regNo: 'UPPC-81001',
    phone: '+919000001007',
    language: 'en',
    requiresMfa: false,
    redirectTo: '/pharmacy',
  },
  {
    accountKey: 'pharmacist-devipur',
    role: 'pharmacist',
    email: 'pharmacist.devipur@sehatsafe.example',
    name: 'Devipur Pharmacist',
    nameHi: 'देवीपुर फ़ार्मासिस्ट',
    divisionOrVillage: 'Devipur Gram Pharmacy',
    divisionOrVillageHi: 'देवीपुर ग्राम फ़ार्मेसी',
    displayCode: 'PH-DVP-002',
    sectorCodes: ['S-5'],
    regNo: 'UPPC-81002',
    phone: '+919000001008',
    language: 'en',
    requiresMfa: false,
    redirectTo: '/pharmacy',
  },
  // Patients (5)
  {
    accountKey: 'patient-meena',
    role: 'patient',
    email: 'meena.patient@sehatsafe.example',
    name: 'Meena Devi',
    nameHi: 'मीना देवी',
    divisionOrVillage: 'Rampur',
    divisionOrVillageHi: 'रामपुर',
    displayCode: 'SS-RMP-0001',
    patientCode: 'SS-RMP-0001',
    sectorCodes: ['S-6'],
    phone: '+919000001011',
    dob: '1974-05-14',
    sex: 'female',
    bloodGroup: 'B+',
    language: 'hi',
    requiresMfa: false,
    redirectTo: '/patient',
    deterministicPatientId: '20000000-0000-4000-8000-000000000101',
    deterministicQrSeed: 'ssqr_demo_meena_ss_rmp_0001_fixed_token',
  },
  {
    accountKey: 'patient-ramesh',
    role: 'patient',
    email: 'ramesh.patient@sehatsafe.example',
    name: 'Ramesh Kumar',
    nameHi: 'रमेश कुमार',
    divisionOrVillage: 'Devipur',
    divisionOrVillageHi: 'देवीपुर',
    displayCode: 'SS-DVP-0002',
    patientCode: 'SS-DVP-0002',
    sectorCodes: ['S-5'],
    phone: '+919000001012',
    dob: '1968-09-22',
    sex: 'male',
    bloodGroup: 'O+',
    language: 'hi',
    requiresMfa: false,
    redirectTo: '/patient',
    deterministicPatientId: '20000000-0000-4000-8000-000000000102',
    deterministicQrSeed: 'ssqr_demo_ramesh_ss_dvp_0002_fixed_token',
  },
  {
    accountKey: 'patient-adreesha',
    role: 'patient',
    email: 'adreesha.patient@sehatsafe.example',
    name: 'Adreesha Das',
    nameHi: 'अद्रीशा दास',
    divisionOrVillage: 'Kishanpur',
    divisionOrVillageHi: 'किशनपुर',
    displayCode: 'SS-KSP-0003',
    patientCode: 'SS-KSP-0003',
    sectorCodes: ['S-1'],
    phone: '+919000001013',
    dob: '1986-02-10',
    sex: 'female',
    bloodGroup: 'A+',
    language: 'hi',
    requiresMfa: false,
    redirectTo: '/patient',
    deterministicPatientId: '20000000-0000-4000-8000-000000000103',
    deterministicQrSeed: 'ssqr_demo_sunita_ss_ksp_0003_fixed_token',
  },
  {
    accountKey: 'patient-gopal',
    role: 'patient',
    email: 'gopal.patient@sehatsafe.example',
    name: 'Gopal Prasad',
    nameHi: 'गोपाल प्रसाद',
    divisionOrVillage: 'Chandanpur',
    divisionOrVillageHi: 'चंदनपुर',
    displayCode: 'SS-CDP-0004',
    patientCode: 'SS-CDP-0004',
    sectorCodes: ['S-4'],
    phone: '+919000001014',
    dob: '1957-12-08',
    sex: 'male',
    bloodGroup: 'AB+',
    language: 'hi',
    requiresMfa: false,
    redirectTo: '/patient',
    deterministicPatientId: '20000000-0000-4000-8000-000000000104',
    deterministicQrSeed: 'ssqr_demo_gopal_ss_cdp_0004_fixed_token',
  },
  {
    accountKey: 'patient-fatima',
    role: 'patient',
    email: 'fatima.patient@sehatsafe.example',
    name: 'Fatima Khatun',
    nameHi: 'फ़ातिमा ख़ातून',
    divisionOrVillage: 'Suryapur',
    divisionOrVillageHi: 'सूर्यपुर',
    displayCode: 'SS-SYP-0005',
    patientCode: 'SS-SYP-0005',
    sectorCodes: ['S-3'],
    phone: '+919000001015',
    dob: '1991-07-19',
    sex: 'female',
    bloodGroup: 'O+',
    language: 'hi',
    requiresMfa: false,
    redirectTo: '/patient',
    deterministicPatientId: '20000000-0000-4000-8000-000000000105',
    deterministicQrSeed: 'ssqr_demo_fatima_ss_syp_0005_fixed_token',
  },
] as const;

export const DEMO_ACCOUNT_BY_KEY = new Map<string, DemoAccountSpec>(
  DEMO_ACCOUNTS.map((acc) => [acc.accountKey, acc])
);

export const DEMO_ACCOUNT_BY_EMAIL = new Map<string, DemoAccountSpec>(
  DEMO_ACCOUNTS.map((acc) => [acc.email.toLowerCase(), acc])
);

let loggedDemoModeStartupWarning = false;

export function isDemoModeEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.DEMO_MODE?.trim().toLowerCase() === 'true';
}

export function logDemoModeStartupWarningOnce(env: NodeJS.ProcessEnv = process.env): void {
  if (!isDemoModeEnabled(env) || loggedDemoModeStartupWarning) return;
  loggedDemoModeStartupWarning = true;
  console.warn(
    JSON.stringify({
      ts: new Date().toISOString(),
      level: 'warn',
      code: 'DEMO_MODE_ENABLED',
      message:
        'DEMO MODE: one-click login is enabled for flagged @sehatsafe.example accounts. Set DEMO_MODE=false right away after demo.',
    })
  );
}

export function resolveDemoAccountByKey(accountKey: string): DemoAccountSpec | null {
  return DEMO_ACCOUNT_BY_KEY.get(accountKey.trim()) ?? null;
}

export function resolveDemoAccountByEmail(email: string | undefined | null): DemoAccountSpec | null {
  if (!email) return null;
  return DEMO_ACCOUNT_BY_EMAIL.get(email.trim().toLowerCase()) ?? null;
}

export function isEligibleDemoAuthUser(
  email: string | undefined | null,
  appMetadata: Record<string, unknown> | undefined | null
): boolean {
  if (!email || !email.toLowerCase().endsWith(DEMO_EMAIL_DOMAIN)) {
    return false;
  }
  return appMetadata?.is_demo === true;
}

export function getSafeDemoAccountsForUi(): SafeDemoAccountCard[] {
  return DEMO_ACCOUNTS.map((acc) => ({
    accountKey: acc.accountKey,
    role: acc.role,
    name: acc.name,
    nameHi: acc.nameHi,
    divisionOrVillage: acc.divisionOrVillage,
    divisionOrVillageHi: acc.divisionOrVillageHi,
    displayCode: acc.displayCode,
    patientCode: acc.patientCode,
  }));
}
