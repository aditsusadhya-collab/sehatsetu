'use client';

import React, { useState } from 'react';
import type { Language } from '@/types/database';
import { getCopy } from '@/lib/i18n';
import { PublicHeader } from '@/components/PublicHeader';
import { StatusBadge } from '@/components/StatusBadge';

export default function EmergencyPage() {
  const [lang, setLang] = useState<Language>('en');
  const t = getCopy(lang);

  return (
    <div className="min-h-screen bg-canvas">
      <PublicHeader lang={lang} onToggleLang={setLang} />

      <main className="mx-auto max-w-3xl space-y-6 px-4 py-6">
        <div className="rounded-lg border border-status-urgent/40 border-t-4 border-t-status-urgent bg-surface p-6">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-2xl font-semibold text-primary-dark">{t.emergency.title}</h1>
            <StatusBadge tone="urgent" label="24x7 Emergency" />
          </div>
          <p className="mb-6 text-base text-muted">{t.emergency.subtitle}</p>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {t.emergency.numbers.map((item) => (
              <a
                key={item.number}
                href={`tel:${item.number}`}
                className="flex min-h-11 flex-col justify-between rounded-lg border border-status-urgent/40 bg-status-urgent-bg p-4 hover:bg-red-100"
              >
                <span className="text-2xl font-semibold text-status-urgent">{item.number}</span>
                <span className="text-sm text-ink">{item.label}</span>
              </a>
            ))}
          </div>
        </div>

        <div className="rounded-lg border border-border bg-surface p-6">
          <h2 className="mb-3 text-lg font-semibold text-ink">{t.emergency.warningSignsTitle}</h2>
          <ul className="list-disc space-y-2 pl-5 text-base text-ink">
            {t.emergency.warningSigns.map((sign) => (
              <li key={sign}>{sign}</li>
            ))}
          </ul>
        </div>
      </main>
    </div>
  );
}
