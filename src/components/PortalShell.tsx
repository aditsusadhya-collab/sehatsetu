'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import type { UserRole, UserStatus } from '@/types/database';
import { StatusBadge } from '@/components/StatusBadge';
import { MfaGate } from '@/components/MfaGate';

export interface CurrentActor {
  userId: string;
  role: UserRole;
  status: UserStatus;
  fullName: string;
  language: 'en' | 'hi';
  villageIds: string[];
  staffVerifiedAt: string | null;
  mfaRequired: boolean;
}

const ROLE_NAV_LINKS: Record<UserRole, Array<{ href: string; label: string; labelHi: string }>> = {
  patient: [
    { href: '/patient', label: 'Home', labelHi: 'होम' },
    { href: '/patient/medicines', label: 'Medicines', labelHi: 'दवाइयाँ' },
    { href: '/patient/vitals', label: 'Add Reading', labelHi: 'जांच दर्ज करें' },
    { href: '/patient/checkin', label: 'Check-in', labelHi: 'साप्ताहिक जांच' },
    { href: '/patient/appointments', label: 'Visits & Referrals', labelHi: 'दौरे और रेफरल' },
    { href: '/patient/timeline', label: 'Timeline', labelHi: 'स्वास्थ्य टाइमलाइन' },
    { href: '/patient/records', label: 'Upload', labelHi: 'रिकॉर्ड अपलोड' },
    { href: '/patient/qr', label: 'My QR', labelHi: 'मेरा QR' },
    { href: '/patient/privacy', label: 'Privacy', labelHi: 'गोपनीयता' },
  ],
  health_worker: [
    { href: '/health-worker', label: 'Patients', labelHi: 'मरीज़' },
    { href: '/health-worker/alerts', label: 'Alerts', labelHi: 'अलर्ट' },
    { href: '/health-worker/referrals', label: 'Referrals', labelHi: 'रेफरल' },
    { href: '/health-worker/review', label: 'Review OCR', labelHi: 'OCR समीक्षा' },
  ],
  doctor: [
    { href: '/doctor', label: 'Patients', labelHi: 'मरीज़' },
    { href: '/doctor/queue', label: 'Visit Queue', labelHi: 'कतार' },
    { href: '/doctor/alerts', label: 'Alerts', labelHi: 'अलर्ट' },
    { href: '/doctor/referrals', label: 'Referrals', labelHi: 'रेफरल' },
    { href: '/doctor/visits', label: 'Availability', labelHi: 'उपलब्धता' },
    { href: '/doctor/scan', label: 'QR Scan', labelHi: 'QR स्कैन' },
  ],
  pharmacist: [
    { href: '/pharmacy', label: 'Inventory & Dispense', labelHi: 'स्टॉक और वितरण' },
    { href: '/pharmacy/expiry', label: 'Expiry', labelHi: 'एक्सपायरी' },
    { href: '/pharmacy/forecasts', label: '30d Forecast', labelHi: '30-दिन पूर्वानुमान' },
    { href: '/pharmacy/deliveries', label: 'Deliveries', labelHi: 'डिलीवरी' },
  ],
  admin: [{ href: '/admin', label: 'Admin', labelHi: 'प्रशासन' }],
};

interface PortalShellProps {
  expectedRole: UserRole;
  title: string;
  children: (actor: CurrentActor) => React.ReactNode;
}

export function PortalShell({ expectedRole, title, children }: PortalShellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [actor, setActor] = useState<CurrentActor | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [langBusy, setLangBusy] = useState(false);

  const loadActor = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/v1/auth/me', { cache: 'no-store' });
      if (res.status === 401) {
        router.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setError(data?.message ?? 'Unable to load account');
        return;
      }
      setActor(data as CurrentActor);
    } catch {
      setError('Network error while checking your session');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadActor();
  }, [loadActor]);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch('/api/v1/auth/logout', { method: 'POST' });
    } finally {
      router.replace('/login');
    }
  }

  async function toggleLanguage() {
    if (!actor) return;
    const next = actor.language === 'en' ? 'hi' : 'en';
    setLangBusy(true);
    try {
      const res = await fetch('/api/v1/auth/language', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ language: next }),
      });
      if (res.ok) {
        setActor({ ...actor, language: next });
      }
    } finally {
      setLangBusy(false);
    }
  }

  const navLinks = ROLE_NAV_LINKS[expectedRole] ?? [];

  return (
    <div className="min-h-screen bg-canvas">
      <header className="border-b border-border bg-surface">
        <div className="grid h-1 w-full grid-cols-3">
          <div className="bg-gov-saffron" />
          <div className="bg-surface" />
          <div className="bg-gov-green" />
        </div>
        <div className="bg-primary-dark px-4 py-3 text-white">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Link href="/" className="text-lg font-semibold text-white">
                {actor?.language === 'hi' ? 'सेहतसेतु' : 'SehatSetu'}
              </Link>
              <span className="rounded bg-white/15 px-2 py-0.5 text-xs text-white">
                {title}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {actor && (
                <button
                  type="button"
                  disabled={langBusy}
                  onClick={toggleLanguage}
                  className="min-h-11 rounded-md border border-white/30 bg-white/10 px-3 text-sm text-white hover:bg-white/20"
                >
                  {actor.language === 'en' ? 'हिंदी' : 'English'}
                </button>
              )}
              <Link
                href="/emergency"
                className="inline-flex min-h-11 items-center rounded-md bg-status-urgent px-3 text-sm font-medium text-white"
              >
                108 / 112
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                className="min-h-11 rounded-md border border-white/30 bg-surface px-3 text-sm font-medium text-primary-dark hover:bg-primary-soft"
              >
                {loggingOut
                  ? actor?.language === 'hi'
                    ? 'साइन आउट...'
                    : 'Signing out...'
                  : actor?.language === 'hi'
                  ? 'साइन आउट'
                  : 'Sign Out'}
              </button>
            </div>
          </div>
        </div>

        {navLinks.length > 0 && (
          <nav className="border-t border-border bg-canvas">
            <div className="mx-auto flex max-w-5xl flex-wrap gap-2 px-4 py-2">
              {navLinks.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`inline-flex min-h-11 items-center rounded-md px-3 text-sm font-medium ${
                      active
                        ? 'bg-primary text-white'
                        : 'border border-border bg-surface text-ink hover:bg-primary-soft'
                    }`}
                  >
                    {actor?.language === 'hi' ? item.labelHi : item.label}
                  </Link>
                );
              })}
            </div>
          </nav>
        )}
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6">
        {loading && (
          <div className="rounded-lg border border-border bg-surface p-6 text-base text-muted">
            Loading portal...
          </div>
        )}

        {!loading && error && (
          <div className="rounded-lg border border-status-urgent/30 bg-status-urgent-bg p-6">
            <p className="mb-3 text-base text-status-urgent">{error}</p>
            <button
              type="button"
              onClick={loadActor}
              className="min-h-11 rounded-md bg-primary px-4 py-2 text-sm text-white"
            >
              Retry
            </button>
          </div>
        )}

        {!loading && !error && actor && actor.role !== expectedRole && (
          <div className="rounded-lg border border-status-urgent/30 bg-surface p-6">
            <div className="mb-2 flex items-center gap-2">
              <StatusBadge tone="urgent" label="Access Denied" />
              <h1 className="text-lg font-semibold text-ink">Wrong portal for your role</h1>
            </div>
            <p className="mb-4 text-base text-muted">
              You are signed in as <span className="font-medium text-ink">{actor.role}</span>.
            </p>
            <Link
              href={`/${actor.role === 'health_worker' ? 'health-worker' : actor.role}`}
              className="inline-flex min-h-11 items-center rounded-md bg-primary px-4 py-2 text-sm text-white"
            >
              Go to your portal
            </Link>
          </div>
        )}

        {!loading && !error && actor && actor.role === expectedRole && actor.status !== 'active' && (
          <div className="rounded-lg border border-border bg-surface p-6">
            <div className="mb-3 flex items-center gap-2">
              <StatusBadge
                tone={actor.status === 'pending' ? 'warn' : 'urgent'}
                label={actor.status === 'pending' ? 'Pending Approval' : 'Suspended'}
              />
              <h1 className="text-lg font-semibold text-ink">Account Not Active</h1>
            </div>
            <p className="text-base text-muted">
              {actor.status === 'pending'
                ? 'Your staff account is inactive until an administrator approves your registration and assigns your villages.'
                : 'Your account has been suspended. Please contact your administrator.'}
            </p>
          </div>
        )}

        {!loading &&
          !error &&
          actor &&
          actor.role === expectedRole &&
          actor.status === 'active' &&
          actor.mfaRequired &&
          (actor.role === 'admin' || actor.role === 'doctor') && (
            <MfaGate role={actor.role} onVerified={loadActor} />
          )}

        {!loading &&
          !error &&
          actor &&
          actor.role === expectedRole &&
          actor.status === 'active' &&
          !actor.mfaRequired &&
          children(actor)}
      </main>
    </div>
  );
}
