'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Language, UserRole } from '@/types/database';
import type { SafeDemoAccountCard } from '@/lib/demo-accounts';
import { getCopy } from '@/lib/i18n';
import { Icon } from '@/components/Icon';

const ROLE_GROUP_ORDER: readonly UserRole[] = [
  'patient',
  'health_worker',
  'doctor',
  'pharmacist',
  'admin',
];

export function DemoLoginPanel({
  accounts,
  lang,
}: {
  accounts: readonly SafeDemoAccountCard[];
  lang: Language;
}) {
  const router = useRouter();
  const t = getCopy(lang);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (accounts.length === 0) return null;

  async function handleSelectDemoAccount(accountKey: string) {
    setBusyKey(accountKey);
    setError(null);
    try {
      const res = await fetch('/api/v1/auth/demo-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountKey }),
      });
      const json = (await res.json()) as { redirectTo?: string; message?: string };
      if (!res.ok) {
        setError(json?.message ?? 'Unable to start demo session');
        return;
      }
      router.push(typeof json.redirectTo === 'string' ? json.redirectTo : '/');
      router.refresh();
    } catch {
      setError('Network error while starting demo session');
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <section
      id="demo-picker"
      aria-label={t.demo.panelTitle}
      className="space-y-4 rounded-md border border-primary/35 bg-primary-soft/55 p-4 sm:p-5"
    >
      <div>
        <h2 className="flex items-center gap-2 font-serif text-lg font-bold text-primary-dark sm:text-xl">
          <Icon name="shield" size={18} />
          <span>{t.demo.panelTitle}</span>
        </h2>
        <p className="mt-1 text-sm text-muted">{t.demo.panelSubtitle}</p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded border border-status-urgent/35 bg-status-urgent-bg px-3 py-2 text-sm text-status-urgent"
        >
          {error}
        </div>
      )}

      <div className="space-y-4">
        {ROLE_GROUP_ORDER.map((role) => {
          const groupAccounts = accounts.filter((a) => a.role === role);
          if (groupAccounts.length === 0) return null;
          return (
            <div key={role} className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-primary-dark">
                {t.demo.roleGroups[role]}
              </h3>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {groupAccounts.map((acc) => {
                  const displayName = lang === 'hi' ? acc.nameHi : acc.name;
                  const displayPlace =
                    lang === 'hi' ? acc.divisionOrVillageHi : acc.divisionOrVillage;
                  const roleLabel = t.demo.roleLabels[acc.role];
                  const isBusy = busyKey === acc.accountKey;
                  const ariaParts = [displayName, roleLabel, displayPlace];
                  if (acc.patientCode) ariaParts.push(acc.patientCode);

                  return (
                    <button
                      key={acc.accountKey}
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => handleSelectDemoAccount(acc.accountKey)}
                      aria-label={ariaParts.join(' — ')}
                      className="flex min-h-11 w-full flex-col items-start justify-between gap-1 rounded border border-border-strong bg-surface p-3 text-left transition-colors hover:border-primary hover:bg-canvas focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-60"
                    >
                      <div className="flex w-full items-start justify-between gap-2">
                        <span className="font-medium text-ink">
                          {isBusy ? t.demo.signingIn : displayName}
                        </span>
                        <span className="shrink-0 rounded border border-border bg-canvas px-1.5 py-0.5 text-[11px] font-medium text-primary-dark">
                          {roleLabel}
                        </span>
                      </div>
                      <span className="text-xs text-muted">{displayPlace}</span>
                      {acc.patientCode && (
                        <span className="mt-0.5 rounded bg-primary-soft px-1.5 py-0.5 font-mono text-[11px] font-medium text-primary-dark">
                          {acc.patientCode}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
