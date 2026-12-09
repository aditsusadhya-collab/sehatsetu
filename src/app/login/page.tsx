'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { Language, UserRole } from '@/types/database';
import { getCopy } from '@/lib/i18n';
import { PublicHeader } from '@/components/PublicHeader';

function portalPathForRole(role: UserRole): string {
  if (role === 'health_worker') return '/health-worker';
  return `/${role}`;
}

export default function LoginPage() {
  const router = useRouter();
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

  return (
    <div className="min-h-screen bg-canvas">
      <PublicHeader lang={lang} onToggleLang={setLang} />

      <main className="mx-auto max-w-md px-4 py-8">
        <div className="rounded-lg border border-border border-t-4 border-t-primary-dark bg-surface p-6">
          <h1 className="mb-2 text-2xl font-semibold text-primary-dark">{t.auth.loginTitle}</h1>
          <p className="mb-6 text-sm text-muted">
            Staff accounts require administrator approval before portal access. Doctors and administrators also verify with MFA.
          </p>

          {error && (
            <div className="mb-4 rounded-md border border-status-urgent/30 bg-status-urgent-bg p-3 text-sm text-status-urgent">
              {error}
            </div>
          )}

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
                className="min-h-11 w-full rounded-md border border-border bg-surface px-3 py-2 text-base text-ink focus:border-primary focus:outline-none"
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
                className="min-h-11 w-full rounded-md border border-border bg-surface px-3 py-2 text-base text-ink focus:border-primary focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="min-h-11 w-full rounded-md bg-primary px-4 py-2 text-base font-medium text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {submitting ? 'Signing in...' : t.auth.submitLogin}
            </button>
          </form>

          <p className="mt-5 text-sm text-muted">
            New to SehatSetu?{' '}
            <Link href="/register" className="font-medium text-primary underline">
              {t.nav.register}
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
