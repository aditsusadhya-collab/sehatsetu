'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { BRAND } from '@/lib/brand';
import type { UserRole, UserStatus } from '@/types/database';
import { Icon, type IconName } from '@/components/Icon';
import { FadeContent } from '@/components/motion/FadeContent';
import { useMotionSettings } from '@/components/motion/MotionProvider';
import { MfaGate } from '@/components/MfaGate';
import { PortalFooter } from '@/components/PortalFooter';
import { StatusBadge } from '@/components/StatusBadge';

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

const ROLE_NAV_LINKS: Record<
  UserRole,
  Array<{ href: string; label: string; labelHi: string; icon: IconName }>
> = {
  patient: [
    { href: '/patient', label: 'Home', labelHi: 'होम', icon: 'hospital' },
    { href: '/patient/medicines', label: 'Medicines', labelHi: 'दवाइयाँ', icon: 'pill' },
    { href: '/patient/vitals', label: 'Add Reading', labelHi: 'जांच दर्ज करें', icon: 'vitals' },
    { href: '/patient/checkin', label: 'Check-in', labelHi: 'साप्ताहिक जांच', icon: 'clipboard' },
    { href: '/patient/appointments', label: 'Visits & Referrals', labelHi: 'दौरे और रेफरल', icon: 'referrals' },
    { href: '/patient/timeline', label: 'Timeline', labelHi: 'स्वास्थ्य टाइमलाइन', icon: 'calendar' },
    { href: '/patient/records', label: 'Upload', labelHi: 'रिकॉर्ड अपलोड', icon: 'upload' },
    { href: '/patient/qr', label: 'My QR', labelHi: 'मेरा QR', icon: 'qr' },
    { href: '/patient/privacy', label: 'Privacy', labelHi: 'गोपनीयता', icon: 'shield' },
  ],
  health_worker: [
    { href: '/health-worker', label: 'Patients', labelHi: 'मरीज़', icon: 'user' },
    { href: '/health-worker/alerts', label: 'Alerts', labelHi: 'अलर्ट', icon: 'urgent' },
    { href: '/health-worker/referrals', label: 'Referrals', labelHi: 'रेफरल', icon: 'referrals' },
    { href: '/health-worker/review', label: 'Review Records', labelHi: 'दस्तावेज़ समीक्षा', icon: 'clipboard' },
  ],
  doctor: [
    { href: '/doctor', label: 'Patients', labelHi: 'मरीज़', icon: 'user' },
    { href: '/doctor/queue', label: 'Visit Queue', labelHi: 'कतार', icon: 'stethoscope' },
    { href: '/doctor/alerts', label: 'Alerts', labelHi: 'अलर्ट', icon: 'urgent' },
    { href: '/doctor/referrals', label: 'Referrals', labelHi: 'रेफरल', icon: 'referrals' },
    { href: '/doctor/visits', label: 'Availability', labelHi: 'उपलब्धता', icon: 'calendar' },
    { href: '/doctor/scan', label: 'QR Scan', labelHi: 'QR स्कैन', icon: 'qr' },
  ],
  pharmacist: [
    { href: '/pharmacy', label: 'Inventory & Dispense', labelHi: 'स्टॉक और वितरण', icon: 'pill' },
    { href: '/pharmacy/expiry', label: 'Expiry', labelHi: 'एक्सपायरी', icon: 'warn' },
    { href: '/pharmacy/forecasts', label: '30d Forecast', labelHi: '30-दिन पूर्वानुमान', icon: 'clipboard' },
    { href: '/pharmacy/deliveries', label: 'Deliveries', labelHi: 'डिलीवरी', icon: 'truck' },
  ],
  admin: [{ href: '/admin', label: 'Admin', labelHi: 'प्रशासन', icon: 'shield' }],
};

interface PortalShellProps {
  expectedRole: UserRole;
  title: string;
  children: (actor: CurrentActor) => React.ReactNode;
}

export function PortalShell({ expectedRole, title, children }: PortalShellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { lowData, toggleLowData } = useMotionSettings();
  const [actor, setActor] = useState<CurrentActor | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [langBusy, setLangBusy] = useState(false);

  const fetchActor = useCallback(async () => {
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
      setError(null);
      setActor(data as CurrentActor);
    } catch {
      setError('Network error while checking your session');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void fetchActor();
    });
    return () => {
      active = false;
    };
  }, [fetchActor]);

  function retryLoadActor() {
    setLoading(true);
    setError(null);
    void fetchActor();
  }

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
  const activeNav = navLinks.find((item) => item.href === pathname);
  const lang = actor?.language ?? 'en';

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <header className="border-b border-border bg-surface">
        <div className="h-1 w-full bg-gov-saffron" />
        <div className="bg-primary-dark px-4 py-3 text-white">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Link href="/" className="flex items-center gap-2 text-white">
                <svg viewBox="0 0 32 32" className="h-7 w-7 shrink-0" aria-hidden="true">
                  <rect width="32" height="32" rx="5" fill="#4F5E22" />
                  <path d="M13 8h6v5h5v6h-5v5h-6v-5H8v-6h5z" fill="#FBF8F0" />
                </svg>
                <span className="font-serif text-lg font-bold">
                  {lang === 'hi' ? BRAND.hi : BRAND.en}
                </span>
              </Link>
              <span className="rounded border border-white/25 bg-white/10 px-2 py-0.5 text-xs font-medium text-white">
                {title}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={toggleLowData}
                aria-pressed={lowData}
                className="inline-flex min-h-11 items-center rounded border border-white/30 bg-white/10 px-2.5 text-xs text-white hover:bg-white/20"
              >
                {lowData ? 'Low Data: On' : 'Low Data: Off'}
              </button>
              {actor && (
                <button
                  type="button"
                  disabled={langBusy}
                  onClick={toggleLanguage}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded border border-white/30 bg-white/10 px-3 text-sm text-white hover:bg-white/20"
                >
                  <Icon name="translate" size={16} />
                  <span>{actor.language === 'en' ? 'हिंदी' : 'English'}</span>
                </button>
              )}
              <Link
                href="/emergency"
                className="inline-flex min-h-11 items-center gap-1.5 rounded bg-status-urgent px-3 text-sm font-medium text-white"
              >
                <Icon name="ambulance" size={16} />
                <span className="font-mono tabular-nums">108 / 112</span>
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                className="min-h-11 rounded border border-white/30 bg-surface px-3 text-sm font-medium text-primary-dark hover:bg-primary-soft"
              >
                {loggingOut
                  ? lang === 'hi'
                    ? 'साइन आउट...'
                    : 'Signing out...'
                  : lang === 'hi'
                  ? 'साइन आउट'
                  : 'Sign Out'}
              </button>
            </div>
          </div>
        </div>

        {navLinks.length > 0 && (
          <nav aria-label="Portal section navigation" className="border-t border-border bg-canvas">
            <div className="mx-auto flex max-w-5xl flex-wrap gap-2 px-4 py-2">
              {navLinks.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`inline-flex min-h-11 items-center gap-1.5 rounded px-3 text-sm font-medium ${
                      active
                        ? 'bg-primary text-white'
                        : 'border border-border bg-surface text-ink hover:bg-primary-soft'
                    }`}
                  >
                    <Icon name={item.icon} size={16} />
                    <span>{lang === 'hi' ? item.labelHi : item.label}</span>
                  </Link>
                );
              })}
            </div>
          </nav>
        )}
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">
        <nav aria-label="Breadcrumb" className="mb-4 text-xs text-muted">
          <ol className="flex flex-wrap items-center gap-1.5">
            <li>
              <Link href="/" className="underline hover:text-ink">
                {lang === 'hi' ? 'मुख्य पृष्ठ' : 'Home'}
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li>
              <span>{title}</span>
            </li>
            {activeNav && (
              <>
                <li aria-hidden="true">/</li>
                <li className="font-medium text-ink">
                  {lang === 'hi' ? activeNav.labelHi : activeNav.label}
                </li>
              </>
            )}
          </ol>
        </nav>

        {loading && (
          <div className="rounded-md border border-border bg-surface p-6 text-base text-muted" aria-busy="true">
            {lang === 'hi' ? 'पोर्टल लोड हो रहा है...' : 'Loading portal...'}
          </div>
        )}

        {!loading && error && (
          <div className="rounded-md border border-status-urgent/35 bg-status-urgent-bg p-6">
            <p className="mb-3 text-base text-status-urgent">{error}</p>
            <button
              type="button"
              onClick={retryLoadActor}
              className="min-h-11 rounded bg-primary px-4 py-2 text-sm text-white hover:bg-primary-dark"
            >
              Retry
            </button>
          </div>
        )}

        {!loading && !error && actor && actor.role !== expectedRole && (
          <div className="rounded-md border border-status-urgent/35 bg-surface p-6">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <StatusBadge tone="urgent" label="Access Denied" />
              <h1 className="font-serif text-lg font-semibold text-ink">Wrong portal for your role</h1>
            </div>
            <p className="mb-4 text-base text-muted">
              You are signed in as <span className="font-medium text-ink">{actor.role}</span>.
            </p>
            <Link
              href={`/${actor.role === 'health_worker' ? 'health-worker' : actor.role}`}
              className="inline-flex min-h-11 items-center rounded bg-primary px-4 py-2 text-sm text-white hover:bg-primary-dark"
            >
              Go to your portal
            </Link>
          </div>
        )}

        {!loading && !error && actor && actor.role === expectedRole && actor.status !== 'active' && (
          <div className="rounded-md border border-border bg-surface p-6">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <StatusBadge
                tone={actor.status === 'pending' ? 'warn' : 'urgent'}
                label={actor.status === 'pending' ? 'Pending Approval' : 'Suspended'}
              />
              <h1 className="font-serif text-lg font-semibold text-ink">Account Not Active</h1>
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
            <MfaGate role={actor.role} onVerified={retryLoadActor} />
          )}

        {!loading &&
          !error &&
          actor &&
          actor.role === expectedRole &&
          actor.status === 'active' &&
          !actor.mfaRequired && (
            <FadeContent key={pathname} duration={0.2}>
              {children(actor)}
            </FadeContent>
          )}
      </main>

      <PortalFooter lang={lang} />
    </div>
  );
}
