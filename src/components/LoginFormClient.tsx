'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import type { Language, UserRole } from '@/types/database';
import type { SafeDemoAccountCard } from '@/lib/demo-accounts';
import { BRAND } from '@/lib/brand';
import { getCopy } from '@/lib/i18n';
import { BrandLogo } from '@/components/BrandLogo';
import { DemoLoginPanel } from '@/components/DemoLoginPanel';
import { PortalFooter } from '@/components/PortalFooter';
import { PublicHeader } from '@/components/PublicHeader';

function portalPathForRole(role: UserRole): string {
  if (role === 'health_worker') return '/health-worker';
  return `/${role}`;
}

function LoginFormContent({
  demoMode,
  demoAccounts,
}: {
  demoMode: boolean;
  demoAccounts: readonly SafeDemoAccountCard[];
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const pendingFlag = searchParams.get('pending') === '1';
  const suspendedFlag = searchParams.get('suspended') === '1';

  const [lang, setLang] = useState<Language>('en');
  const t = getCopy(lang);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.message ?? 'Sign in failed');
        return;
      }

      router.push(portalPathForRole(data.role as UserRole));
    } catch {
      setError('Network error while signing in');
    } finally {
      setSubmitting(false);
    }
  }

  const manualForm = (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label htmlFor="login-email" className="mb-1 block text-sm font-medium text-ink">
          {t.auth.email}
        </label>
        <input
          id="login-email"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="min-h-11 w-full rounded border border-border-strong bg-surface px-3 py-2 text-base text-ink focus:border-primary"
        />
      </div>

      <div>
        <label htmlFor="login-password" className="mb-1 block text-sm font-medium text-ink">
          {t.auth.password}
        </label>
        <input
          id="login-password"
          type="password"
          required
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="min-h-11 w-full rounded border border-border-strong bg-surface px-3 py-2 text-base text-ink focus:border-primary"
        />
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="min-h-11 w-full rounded bg-primary px-4 py-2 text-base font-medium text-white hover:bg-primary-dark disabled:opacity-60"
      >
        {submitting ? 'Signing in...' : t.auth.submitLogin}
      </button>
    </form>
  );

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <PublicHeader lang={lang} onToggleLang={setLang} />

      <main className={`mx-auto w-full flex-1 px-4 py-8 ${demoMode ? 'max-w-4xl' : 'max-w-md'}`}>
        <div className="space-y-6 rounded-md border border-border border-t-4 border-t-primary-dark bg-surface p-5 sm:p-6">
          <div>
            <h1 className="mb-2 flex items-center gap-2.5 font-serif text-2xl font-bold text-primary-dark">
              <BrandLogo size={30} />
              <span>{t.auth.loginTitle}</span>
            </h1>
            <p className="text-sm text-muted">
              Staff accounts require administrator approval before portal access. Doctors and
              administrators verify with MFA.
            </p>
          </div>

          {pendingFlag && (
            <div className="rounded border border-status-warn/35 bg-status-warn-bg p-3 text-sm text-status-warn">
              Your staff account is pending administrator verification.
            </div>
          )}

          {suspendedFlag && (
            <div className="rounded border border-status-urgent/35 bg-status-urgent-bg p-3 text-sm text-status-urgent">
              Your account is suspended. Please contact your clinic administrator.
            </div>
          )}

          {error && (
            <div className="rounded border border-status-urgent/35 bg-status-urgent-bg p-3 text-sm text-status-urgent">
              {error}
            </div>
          )}

          {demoMode && <DemoLoginPanel accounts={demoAccounts} lang={lang} />}

          {demoMode ? (
            <details className="rounded border border-border bg-canvas p-4">
              <summary className="cursor-pointer text-sm font-medium text-primary-dark">
                {t.demo.manualFormToggle}
              </summary>
              <div className="mt-4 max-w-md">{manualForm}</div>
            </details>
          ) : (
            manualForm
          )}

          <p className="text-sm text-muted">
            New to {BRAND.en}?{' '}
            <Link href="/register" className="font-medium text-primary underline hover:text-primary-dark">
              {t.nav.register}
            </Link>
          </p>
        </div>
      </main>

      <PortalFooter lang={lang} />
    </div>
  );
}

export function LoginFormClient({
  demoMode,
  demoAccounts,
}: {
  demoMode: boolean;
  demoAccounts: readonly SafeDemoAccountCard[];
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-canvas p-8 text-center text-base text-muted">
          Loading sign-in form...
        </div>
      }
    >
      <LoginFormContent demoMode={demoMode} demoAccounts={demoAccounts} />
    </Suspense>
  );
}
