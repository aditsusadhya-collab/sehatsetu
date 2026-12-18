'use client';

import React, { useCallback, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { Language, UserRole } from '@/types/database';
import type { LiveDemoPersonCard } from '@/lib/demo-people';
import { getCopy } from '@/lib/i18n';
import { Icon, type IconName } from '@/components/Icon';

interface RoleCardMeta {
  queryRole: 'patient' | 'doctor' | 'health_worker' | 'pharmacy' | 'admin';
  roleKey: UserRole;
  icon: IconName;
}

const ROLE_CARDS: readonly RoleCardMeta[] = [
  { queryRole: 'patient', roleKey: 'patient', icon: 'user' },
  { queryRole: 'doctor', roleKey: 'doctor', icon: 'stethoscope' },
  { queryRole: 'health_worker', roleKey: 'health_worker', icon: 'clipboard' },
  { queryRole: 'pharmacy', roleKey: 'pharmacist', icon: 'pill' },
  { queryRole: 'admin', roleKey: 'admin', icon: 'shield' },
];

export function DemoLoginPanel({ lang }: { lang: Language }) {
  const router = useRouter();
  const t = getCopy(lang);

  const [selectedRole, setSelectedRole] = useState<RoleCardMeta | null>(null);
  const [people, setPeople] = useState<LiveDemoPersonCard[]>([]);
  const [loadingPeople, setLoadingPeople] = useState(false);
  const [peopleError, setPeopleError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [loginError, setLoginError] = useState<string | null>(null);

  const loadRolePeople = useCallback(
    async (roleCard: RoleCardMeta) => {
      setSelectedRole(roleCard);
      setLoadingPeople(true);
      setPeopleError(null);
      setLoginError(null);
      setPeople([]);

      try {
        const res = await fetch(
          `/api/v1/auth/demo-people?role=${encodeURIComponent(roleCard.queryRole)}`,
          { cache: 'no-store' }
        );
        const json = (await res.json()) as {
          items?: LiveDemoPersonCard[];
          message?: string;
        };
        if (!res.ok) {
          setPeopleError(json?.message ?? t.demo.emptyPeopleFallback);
          return;
        }
        const items = json.items ?? [];
        setPeople(items);
        if (items.length === 0) {
          setPeopleError(json?.message ?? t.demo.emptyPeopleFallback);
        }
      } catch {
        setPeopleError(t.demo.emptyPeopleFallback);
      } finally {
        setLoadingPeople(false);
      }
    },
    [t.demo.emptyPeopleFallback]
  );

  async function handleSelectDemoPerson(accountKey: string) {
    setBusyKey(accountKey);
    setLoginError(null);
    try {
      const res = await fetch('/api/v1/auth/demo-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountKey }),
      });
      const json = (await res.json()) as { redirectTo?: string; message?: string };
      if (!res.ok) {
        setLoginError(json?.message ?? 'Unable to start demo session');
        return;
      }
      router.push(typeof json.redirectTo === 'string' ? json.redirectTo : '/');
      router.refresh();
    } catch {
      setLoginError('Network error while starting demo session');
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

      {/* Step 1: Role selector cards */}
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-primary-dark">
          {t.demo.chooseRolePrompt}
        </p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {ROLE_CARDS.map((card) => {
            const active = selectedRole?.queryRole === card.queryRole;
            const roleLabel = t.demo.roleLabels[card.roleKey];
            return (
              <button
                key={card.queryRole}
                type="button"
                aria-pressed={active}
                aria-label={`${roleLabel}`}
                onClick={() => void loadRolePeople(card)}
                className={`flex min-h-11 items-center gap-2 rounded border px-3 py-2.5 text-left text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-primary ${
                  active
                    ? 'border-primary-dark bg-primary text-white'
                    : 'border-border-strong bg-surface text-ink hover:border-primary hover:bg-canvas'
                }`}
              >
                <Icon name={card.icon} size={16} />
                <span>{roleLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {loginError && (
        <div
          role="alert"
          className="rounded border border-status-urgent/35 bg-status-urgent-bg px-3 py-2 text-sm text-status-urgent"
        >
          {loginError}
        </div>
      )}

      {/* Step 2: Live seeded people fetched from DB for the selected role */}
      {selectedRole && (
        <div className="space-y-3 border-t border-border pt-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary-dark">
            {t.demo.peopleListHeading} — {t.demo.roleLabels[selectedRole.roleKey]}
          </p>

          {loadingPeople && (
            <div
              aria-busy="true"
              aria-label={t.demo.loadingPeople}
              className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3"
            >
              <p className="col-span-full text-xs text-muted">{t.demo.loadingPeople}</p>
              {[0, 1, 2].map((slot) => (
                <div
                  key={slot}
                  className="h-20 animate-pulse rounded border border-border bg-surface/80 p-3"
                />
              ))}
            </div>
          )}

          {!loadingPeople && peopleError && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded border border-status-urgent/35 bg-status-urgent-bg px-3 py-2.5 text-sm text-status-urgent"
            >
              <span>{peopleError}</span>
              <button
                type="button"
                onClick={() => void loadRolePeople(selectedRole)}
                className="min-h-11 rounded border border-status-urgent/40 bg-surface px-3 text-xs font-medium text-ink hover:bg-canvas"
              >
                {t.demo.retry}
              </button>
            </div>
          )}

          {!loadingPeople && (people.length > 0 || selectedRole.roleKey === 'patient') && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {people.map((person) => {
                const isBusy = busyKey === person.accountKey;
                return (
                  <button
                    key={person.accountKey}
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() => void handleSelectDemoPerson(person.accountKey)}
                    aria-label={`${person.displayName} · ${person.divisionOrVillage} · ${person.code}`}
                    className="flex min-h-11 w-full flex-col items-start justify-between gap-1 rounded border border-border-strong bg-surface p-3 text-left transition-colors hover:border-primary hover:bg-canvas focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-60"
                  >
                    <div className="flex w-full items-start justify-between gap-2">
                      <span className="font-medium text-ink">
                        {isBusy ? t.demo.signingIn : person.displayName}
                      </span>
                      <span className="shrink-0 rounded bg-primary-soft px-1.5 py-0.5 font-mono text-[11px] font-medium text-primary-dark">
                        {person.code}
                      </span>
                    </div>
                    <span className="text-xs text-muted">{person.divisionOrVillage}</span>
                  </button>
                );
              })}

              {selectedRole.roleKey === 'patient' && (
                <Link
                  href="/register?role=patient"
                  className="flex min-h-11 w-full flex-col items-start justify-center gap-1 rounded border-2 border-dashed border-primary/50 bg-surface p-3 text-left transition-colors hover:border-primary hover:bg-canvas focus-visible:outline-2 focus-visible:outline-primary"
                >
                  <span className="flex items-center gap-1.5 font-medium text-primary-dark">
                    <Icon name="arrowRight" size={16} />
                    <span>{t.demo.createNewPatient}</span>
                  </span>
                  <span className="text-xs text-muted">{t.demo.createNewPatientDesc}</span>
                </Link>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
