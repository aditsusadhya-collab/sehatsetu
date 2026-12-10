'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import type { Language } from '@/types/database';
import { getCopy } from '@/lib/i18n';
import { Icon, type IconName } from '@/components/Icon';
import { PortalFooter } from '@/components/PortalFooter';
import { PublicHeader } from '@/components/PublicHeader';
import { VillageClusterMap } from '@/components/VillageClusterMap';

const ROLE_ICONS: IconName[] = ['user', 'clipboard', 'stethoscope', 'pill'];

export default function LandingPage() {
  const [lang, setLang] = useState<Language>('en');
  const t = getCopy(lang);

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <PublicHeader lang={lang} onToggleLang={setLang} />

      <main className="mx-auto w-full max-w-5xl flex-1 space-y-8 px-4 py-8">
        <section className="rounded-md border border-border border-l-4 border-l-primary-dark bg-surface p-6">
          <p className="mb-2 inline-block rounded bg-primary-soft px-3 py-1 text-sm font-medium text-primary-dark">
            {t.tagline}
          </p>
          <h1 className="mb-3 font-serif text-2xl font-bold text-primary-dark sm:text-3xl">
            {t.landing.title}
          </h1>
          <p className="mb-6 max-w-3xl text-base text-muted">{t.landing.subtitle}</p>

          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <Link
              href="/register"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded bg-primary px-5 py-2.5 text-base font-medium text-white hover:bg-primary-dark"
            >
              <span>{t.landing.getStarted}</span>
              <Icon name="arrowRight" size={16} />
            </Link>
            <Link
              href="/login"
              className="inline-flex min-h-11 items-center justify-center rounded border border-border-strong bg-surface px-5 py-2.5 text-base font-medium text-primary-dark hover:bg-primary-soft"
            >
              {t.landing.signIn}
            </Link>
            <Link
              href="/emergency"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded border border-status-urgent/45 bg-status-urgent-bg px-5 py-2.5 text-base font-medium text-status-urgent hover:border-status-urgent"
            >
              <Icon name="ambulance" size={18} />
              <span>{t.landing.emergencyCta}</span>
            </Link>
          </div>
        </section>

        <VillageClusterMap lang={lang} />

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
      </main>

      <PortalFooter lang={lang} />
    </div>
  );
}
