'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { Language } from '@/types/database';
import { getCopy } from '@/lib/i18n';
import { DEMO_CONDITION_COUNT, DEMO_SECTOR_COUNT, VISIT_CYCLE_DAYS } from '@/lib/demo-catalog';
import { DEMO_ROLE_CONFIG, DEMO_WHITELISTED_ROLES, type DemoRole } from '@/lib/demo-login';
import { Icon, type IconName } from '@/components/Icon';
import { FadeContent } from '@/components/motion/FadeContent';
import {
  MotionHeroHeading,
  MotionStatNumber,
  NoticeTicker,
} from '@/components/motion/LazyMotionWrappers';
import { PortalFooter } from '@/components/PortalFooter';
import { PublicHeader } from '@/components/PublicHeader';
import { VillageClusterMap } from '@/components/VillageClusterMap';

const ROLE_ICONS: IconName[] = ['user', 'clipboard', 'stethoscope', 'pill'];

export function LandingPageClient({
  escalationMinutes,
  sectorCount = DEMO_SECTOR_COUNT,
  visitCycleDays = VISIT_CYCLE_DAYS,
  conditionCount = DEMO_CONDITION_COUNT,
  demoMode = false,
}: {
  escalationMinutes: number;
  sectorCount?: number;
  visitCycleDays?: number;
  conditionCount?: number;
  demoMode?: boolean;
}) {
  const router = useRouter();
  const [lang, setLang] = useState<Language>('en');
  const [demoLoadingRole, setDemoLoadingRole] = useState<DemoRole | null>(null);
  const [demoError, setDemoError] = useState<string | null>(null);
  const t = getCopy(lang);

  async function handleDemoLogin(role: DemoRole) {
    setDemoLoadingRole(role);
    setDemoError(null);
    try {
      const res = await fetch('/api/v1/auth/demo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role }),
      });
      const json = await res.json();
      if (!res.ok) {
        setDemoError(json?.message ?? 'Unable to open demo account');
        return;
      }
      router.push(typeof json.redirectTo === 'string' ? json.redirectTo : DEMO_ROLE_CONFIG[role].redirectTo);
    } catch {
      setDemoError('Network error while starting demo session');
    } finally {
      setDemoLoadingRole(null);
    }
  }

  const notices =
    lang === 'hi'
      ? [
          'हर 15 दिन गाँव में डॉक्टर परामर्श शिविर सक्रिय',
          'आपातकाल के लिए 108 (एम्बुलेंस) या 112 पर कॉल करें — आपातकालीन नंबर ऑफलाइन काम करते हैं',
          'केवल डेमो डेटा — काल्पनिक ग्रामीण क्लिनिक रिकॉर्ड',
        ]
      : [
          '15-day visiting doctor network active across 6 Demo Region sectors',
          'Emergency? Dial 108 or 112 anytime — emergency numbers work offline',
          'Demo data — fictional village records for rural care demonstration',
        ];

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <PublicHeader lang={lang} onToggleLang={setLang} />

      <main className="mx-auto w-full max-w-5xl flex-1 space-y-6 px-4 py-6">
        <NoticeTicker notices={notices} />

        <section className="rounded-md border border-border border-l-4 border-l-primary-dark bg-surface p-6">
          <p className="mb-2 inline-block rounded bg-primary-soft px-3 py-1 text-sm font-medium text-primary-dark">
            {t.tagline}
          </p>
          <MotionHeroHeading
            text={t.landing.title}
            className="mb-3 font-serif text-2xl font-bold text-primary-dark sm:text-3xl"
          />
          <p className="mb-6 max-w-3xl text-base text-muted">{t.landing.subtitle}</p>

          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <Link
              href="/register"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded bg-primary px-5 py-2.5 text-base font-medium text-white transition-colors hover:bg-primary-dark active:scale-[0.99]"
            >
              <span>{t.landing.getStarted}</span>
              <Icon name="arrowRight" size={16} />
            </Link>
            <Link
              href="/login"
              className="inline-flex min-h-11 items-center justify-center rounded border border-border-strong bg-surface px-5 py-2.5 text-base font-medium text-primary-dark transition-colors hover:bg-primary-soft active:scale-[0.99]"
            >
              {t.landing.signIn}
            </Link>
            <Link
              href="/emergency"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded border border-status-urgent/45 bg-status-urgent-bg px-5 py-2.5 text-base font-medium text-status-urgent transition-colors hover:border-status-urgent active:scale-[0.99]"
            >
              <Icon name="ambulance" size={18} />
              <span>{t.landing.emergencyCta}</span>
            </Link>
          </div>
        </section>

        {/* Real network configuration counters (clearly labelled Demo data) */}
        <section aria-label="Network overview metrics" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-md border border-border bg-surface p-4">
            <p className="text-xs text-muted">{lang === 'hi' ? 'डेमो सेक्टर' : 'Demo Sectors'}</p>
            <p className="mt-1 text-2xl text-primary-dark">
              <MotionStatNumber value={sectorCount} />
            </p>
          </div>
          <div className="rounded-md border border-border bg-surface p-4">
            <p className="text-xs text-muted">{lang === 'hi' ? 'डॉक्टर दौरा चक्र' : 'Doctor Visit Cycle'}</p>
            <p className="mt-1 text-2xl text-primary-dark">
              <MotionStatNumber value={visitCycleDays} suffix={lang === 'hi' ? ' दिन' : 'd'} />
            </p>
          </div>
          <div className="rounded-md border border-border bg-surface p-4">
            <p className="text-xs text-muted">{lang === 'hi' ? 'प्रमुख स्वास्थ्य स्थितियाँ' : 'Key Conditions'}</p>
            <p className="mt-1 text-2xl text-primary-dark">
              <MotionStatNumber value={conditionCount} />
            </p>
          </div>
          <div className="rounded-md border border-border bg-surface p-4">
            <p className="text-xs text-muted">{lang === 'hi' ? 'अलर्ट एस्केलेशन' : 'Alert Escalation'}</p>
            <p className="mt-1 text-lg leading-tight text-status-urgent sm:text-2xl">
              <MotionStatNumber
                value={escalationMinutes}
                suffix={lang === 'hi' ? ' मि. लक्ष्य' : ' min target'}
              />
            </p>
          </div>
        </section>

        <VillageClusterMap lang={lang} />

        {demoMode && (
          <section
            aria-label={lang === 'hi' ? 'डेमो आज़माएँ' : 'Try the demo'}
            className="rounded-md border border-primary/35 bg-primary-soft/60 p-5"
          >
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-serif text-xl font-semibold text-primary-dark">
                {lang === 'hi' ? 'डेमो आज़माएँ (फ़िक्शनल डेटा)' : 'Try the demo (fictional data)'}
              </h2>
              <span className="text-xs text-muted">
                {lang === 'hi'
                  ? 'डॉक्टर व एडमिन लॉगिन TOTP से सुरक्षित हैं'
                  : 'Doctor and admin portals stay TOTP-protected'}
              </span>
            </div>
            {demoError && (
              <p className="mb-3 rounded border border-status-urgent/30 bg-status-urgent-bg px-3 py-2 text-sm text-status-urgent">
                {demoError}
              </p>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {DEMO_WHITELISTED_ROLES.map((role) => {
                const cfg = DEMO_ROLE_CONFIG[role];
                const isBusy = demoLoadingRole === role;
                return (
                  <button
                    key={role}
                    type="button"
                    disabled={demoLoadingRole !== null}
                    onClick={() => handleDemoLogin(role)}
                    className="min-h-11 rounded border border-border-strong bg-surface p-3.5 text-left transition-colors hover:border-primary hover:bg-canvas disabled:opacity-60"
                  >
                    <span className="block font-medium text-primary-dark">
                      {isBusy
                        ? lang === 'hi'
                          ? 'खुल रहा है...'
                          : 'Opening...'
                        : lang === 'hi'
                        ? cfg.labelHi
                        : cfg.labelEn}
                    </span>
                    <span className="mt-0.5 block text-xs text-muted">
                      {lang === 'hi' ? cfg.subtitleHi : cfg.subtitleEn}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        <FadeContent duration={0.28} delay={0.08}>
          <section>
            <h2 className="mb-4 font-serif text-xl font-semibold text-primary-dark">
              {t.landing.rolesTitle}
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {t.landing.roles.map((item, idx) => (
                <div
                  key={item.title}
                  className="rounded-md border border-border border-t-4 border-t-primary bg-surface p-5"
                >
                  <div className="mb-1.5 flex items-center gap-2 text-primary-dark">
                    <Icon name={ROLE_ICONS[idx] ?? 'hospital'} size={20} />
                    <h3 className="font-serif text-lg font-semibold text-ink">{item.title}</h3>
                  </div>
                  <p className="text-base text-muted">{item.desc}</p>
                </div>
              ))}
            </div>
          </section>
        </FadeContent>
      </main>

      <PortalFooter lang={lang} />
    </div>
  );
}
