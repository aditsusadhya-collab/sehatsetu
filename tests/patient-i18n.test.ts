import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect, vi } from 'vitest';
import {
  getPatientCopy,
  LANGUAGE_STORAGE_KEY,
  patientEn,
  patientHi,
  readStoredLanguage,
  wrapWithEnglishFallback,
  writeStoredLanguage,
} from '@/lib/i18n';

function collectLeafPaths(obj: Record<string, unknown>, prefix = ''): Array<[string, unknown]> {
  const out: Array<[string, unknown]> = [];
  for (const [k, v] of Object.entries(obj)) {
    const next = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'object' && v !== null && !Array.isArray(v)) {
      out.push(...collectLeafPaths(v as Record<string, unknown>, next));
    } else {
      out.push([next, v]);
    }
  }
  return out;
}

describe('Patient portal Hindi i18n (T11)', () => {
  it('has a non-empty Hindi value for every patient-namespace English key', () => {
    const enLeaves = collectLeafPaths(patientEn as unknown as Record<string, unknown>);
    expect(enLeaves.length).toBeGreaterThan(100);

    for (const [path] of enLeaves) {
      const segments = path.split('.');
      let cur: unknown = patientHi;
      for (const seg of segments) {
        cur = (cur as Record<string, unknown> | undefined)?.[seg];
      }
      expect(typeof cur, `Missing or non-string Hindi value for patient.${path}`).toBe('string');
      expect((cur as string).trim().length, `Empty Hindi value for patient.${path}`).toBeGreaterThan(
        0
      );
    }

    const hiProxy = getPatientCopy('hi');
    expect(hiProxy.home.welcomePrefix).toBe('नमस्ते,');
    expect(hiProxy.vitals.types.bp).toContain('रक्तचाप (BP)');
    expect(hiProxy.medicines.title).toContain('दवा');
  });

  it('falls back to English for missing keys and logs warnings only outside production', () => {
    const origEnv = process.env.NODE_ENV;
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    try {
      (process.env as Record<string, string | undefined>).NODE_ENV = 'development';
      const devProxy = wrapWithEnglishFallback(
        'hi',
        { home: { welcomePrefix: 'नमस्ते,' } },
        patientEn,
        'patient'
      );

      expect(devProxy.home.welcomePrefix).toBe('नमस्ते,');
      expect(devProxy.home.activePatient).toBe(patientEn.home.activePatient);
      expect(devProxy.vitals.formTitle).toBe(patientEn.vitals.formTitle);
      expect(warnSpy).toHaveBeenCalledTimes(3); // missing key, missing section, missing key

      warnSpy.mockClear();
      (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
      const prodProxy = wrapWithEnglishFallback('hi', {}, patientEn, 'patient');
      expect(prodProxy.qr.generateButton).toBe(patientEn.qr.generateButton);
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = origEnv;
      warnSpy.mockRestore();
    }
  });

  it('persists language choice via localStorage helpers', () => {
    const storage = new Map<string, string>();
    const origWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: (k: string) => storage.get(k) ?? null,
        setItem: (k: string, v: string) => void storage.set(k, v),
      },
    };

    try {
      expect(readStoredLanguage()).toBeNull();
      writeStoredLanguage('hi');
      expect(storage.get(LANGUAGE_STORAGE_KEY)).toBe('hi');
      expect(readStoredLanguage()).toBe('hi');
      storage.set(LANGUAGE_STORAGE_KEY, 'fr');
      expect(readStoredLanguage()).toBeNull();
    } finally {
      if (origWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        (globalThis as { window?: unknown }).window = origWindow;
      }
    }
  });

  it('wires all nine patient portal routes to getPatientCopy and Hindi PortalShell titles', () => {
    const routes = [
      'src/app/patient/page.tsx',
      'src/app/patient/appointments/page.tsx',
      'src/app/patient/checkin/page.tsx',
      'src/app/patient/medicines/page.tsx',
      'src/app/patient/privacy/page.tsx',
      'src/app/patient/qr/page.tsx',
      'src/app/patient/records/page.tsx',
      'src/app/patient/timeline/page.tsx',
      'src/app/patient/vitals/page.tsx',
    ];

    for (const relPath of routes) {
      const src = readFileSync(join(process.cwd(), relPath), 'utf8');
      expect(src, `Expected titleHi in ${relPath}`).toContain('titleHi=');
      if (relPath !== 'src/app/patient/timeline/page.tsx') {
        expect(src, `Expected getPatientCopy in ${relPath}`).toContain('getPatientCopy');
      }
    }

    const timelineView = readFileSync(
      join(process.cwd(), 'src/components/PatientTimelineView.tsx'),
      'utf8'
    );
    expect(timelineView).toContain('getPatientCopy');
    expect(timelineView).toContain("language = 'en'");
  });
});
