'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import type { Language } from '@/types/database';
import { getCopy } from '@/lib/i18n';
import { PublicHeader } from '@/components/PublicHeader';
import { VillageClusterMap } from '@/components/VillageClusterMap';

export default function LandingPage() {
  const [lang, setLang] = useState<Language>('en');
  const t = getCopy(lang);

  return (
    <div className="min-h-screen bg-canvas">
      <PublicHeader lang={lang} onToggleLang={setLang} />

      <main className="mx-auto max-w-5xl space-y-8 px-4 py-8">
        <section className="rounded-lg border border-border border-l-4 border-l-primary-dark bg-surface p-6">
          <p className="mb-2 inline-block rounded-md bg-primary-soft px-3 py-1 text-sm font-medium text-primary-dark">
            {t.tagline}
          </p>
          <h1 className="mb-3 text-2xl font-semibold text-primary-dark sm:text-3xl">
            {t.landing.title}
          </h1>
          <p className="mb-6 max-w-3xl text-base text-muted">
            {t.landing.subtitle}
          </p>

          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <Link
              href="/register"
              className="inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-5 py-2.5 text-base font-medium text-white hover:bg-primary-dark"
            >
              {t.landing.getStarted}
            </Link>
            <Link
              href="/login"
              className="inline-flex min-h-11 items-center justify-center rounded-md border border-primary-dark bg-surface px-5 py-2.5 text-base font-medium text-primary-dark hover:bg-primary-soft"
            >
              {t.landing.signIn}
            </Link>
            <Link
              href="/emergency"
              className="inline-flex min-h-11 items-center justify-center rounded-md border border-status-urgent/40 bg-status-urgent-bg px-5 py-2.5 text-base font-medium text-status-urgent"
            >
              {t.landing.emergencyCta}
            </Link>
          </div>
        </section>

        <VillageClusterMap lang={lang} />

        <section>
          <h2 className="mb-4 text-xl font-semibold text-primary-dark">{t.landing.rolesTitle}</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {t.landing.roles.map((item) => (
              <div
                key={item.title}
                className="rounded-lg border border-border border-t-4 border-t-primary bg-surface p-5"
              >
                <h3 className="mb-1 text-lg font-medium text-ink">{item.title}</h3>
                <p className="text-base text-muted">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="mt-12 border-t border-border bg-primary-dark px-4 py-6 text-sm text-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
          <span>
            {t.brand} · {lang === 'hi' ? 'सार्वजनिक ग्रामीण स्वास्थ्य सेवा मंच' : 'Public Rural Continuity-of-Care Portal'}
          </span>
          <Link href="/emergency" className="underline text-white">
            {lang === 'hi' ? 'आपातकालीन सहायता: 108 / 112' : '24x7 Emergency Helplines: 108 / 112'}
          </Link>
        </div>
      </footer>
    </div>
  );
}
