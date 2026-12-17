export const DEMO_WHITELISTED_ROLES = ['patient', 'health_worker', 'pharmacist'] as const;

export type DemoRole = (typeof DEMO_WHITELISTED_ROLES)[number];

export interface DemoAccountMeta {
  role: DemoRole;
  email: string;
  redirectTo: string;
  labelEn: string;
  labelHi: string;
  subtitleEn: string;
  subtitleHi: string;
}

export const DEMO_ROLE_CONFIG: Record<DemoRole, DemoAccountMeta> = {
  patient: {
    role: 'patient',
    email: 'patient.rampur.seed@sehatsetu.example',
    redirectTo: '/patient',
    labelEn: 'Patient Demo',
    labelHi: 'मरीज़ डेमो',
    subtitleEn: 'View prescriptions, vitals & check-ins',
    subtitleHi: 'प्रिस्क्रिप्शन, जांच और चेक-इन देखें',
  },
  health_worker: {
    role: 'health_worker',
    email: 'hw.rampur.seed@sehatsetu.example',
    redirectTo: '/health-worker',
    labelEn: 'Health Worker Demo',
    labelHi: 'स्वास्थ्य कार्यकर्ता डेमो',
    subtitleEn: 'Log vitals, upload prescriptions & alerts',
    subtitleHi: 'जांच दर्ज करें, प्रिस्क्रिप्शन अपलोड करें',
  },
  pharmacist: {
    role: 'pharmacist',
    email: 'pharmacist.seed@sehatsetu.example',
    redirectTo: '/pharmacy',
    labelEn: 'Pharmacy Demo',
    labelHi: 'फ़ार्मेसी डेमो',
    subtitleEn: 'Generic stock, FEFO & demand estimate',
    subtitleHi: 'जेनेरिक स्टॉक और मांग अनुमान',
  },
};

export function isDemoModeEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.DEMO_MODE?.trim().toLowerCase() === 'true';
}

export function isWhitelistedDemoRole(role: string): role is DemoRole {
  return (DEMO_WHITELISTED_ROLES as readonly string[]).includes(role);
}

export function resolveDemoAccount(role: string): DemoAccountMeta | null {
  if (!isWhitelistedDemoRole(role)) {
    return null;
  }
  return DEMO_ROLE_CONFIG[role];
}
