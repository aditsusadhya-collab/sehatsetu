'use client';

import React, { useState } from 'react';
import type { Language } from '@/types/database';
import { getCopy } from '@/lib/i18n';
import { Icon } from '@/components/Icon';
import { PortalFooter } from '@/components/PortalFooter';
import { PublicHeader } from '@/components/PublicHeader';
import { StatusBadge } from '@/components/StatusBadge';

export default function EmergencyPage() {
  const [lang, setLang] = useState<Language>('en');
  const t = getCopy(lang);

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <PublicHeader lang={lang} onToggleLang={setLang} />

      <main className="mx-auto w-full max-w-3xl flex-1 space-y-6 px-4 py-6">
        <div className="rounded-md border border-status-urgent/45 border-t-4 border-t-status-urgent bg-surface p-6">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h1 className="flex items-center gap-2 font-serif text-2xl font-bold text-primary-dark">
              <Icon name="ambulance" size={24} className="text-status-urgent" />
              <span>{t.emergency.title}</span>
            </h1>
            <StatusBadge tone="urgent" label="24x7 Emergency" />
          </div>
          <p className="mb-6 text-base text-muted">{t.emergency.subtitle}</p>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {t.emergency.numbers.map((item) => (
              <a
                key={item.number}
                href={`tel:${item.number}`}
                className="flex min-h-11 flex-col justify-between rounded border border-status-urgent/45 bg-status-urgent-bg p-4 hover:border-status-urgent"
              >
                <span className="font-mono text-2xl font-semibold tabular-nums text-status-urgent">
                  {item.number}
                </span>
                <span className="text-sm text-ink">{item.label}</span>
              </a>
            ))}
          </div>
        </div>

        <div className="rounded-md border border-border bg-surface p-6">
          <h2 className="mb-3 font-serif text-lg font-semibold text-ink">
            {t.emergency.warningSignsTitle}
          </h2>
          <ul className="list-disc space-y-2 pl-5 text-base text-ink">
            {t.emergency.warningSigns.map((sign) => (
              <li key={sign}>{sign}</li>
            ))}
          </ul>
        </div>
      </main>

      <PortalFooter lang={lang} />
    </div>
  );
}
