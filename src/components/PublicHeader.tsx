'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { Language } from '@/types/database';
import { getCopy } from '@/lib/i18n';

interface PublicHeaderProps {
  lang: Language;
  onToggleLang: (next: Language) => void;
}

export function PublicHeader({ lang, onToggleLang }: PublicHeaderProps) {
  const t = getCopy(lang);
  const pathname = usePathname();

  return (
    <header className="border-b border-border bg-surface">
      {/* Civic tricolor top hairline */}
      <div className="grid h-1 w-full grid-cols-3">
        <div className="bg-gov-saffron" />
        <div className="bg-surface" />
        <div className="bg-gov-green" />
      </div>

      {/* Official civic utility bar */}
      <div className="bg-primary-dark px-4 py-2 text-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 text-sm">
          <span>
            {lang === 'hi'
              ? 'ग्रामीण निरंतर स्वास्थ्य सेवा पोर्टल · हर 15 दिन डॉक्टर परामर्श'
              : 'Rural Continuity-of-Care Portal · 15-Day Doctor Visit Network'}
          </span>
          <Link href="/emergency" className="font-medium underline text-white">
            {t.emergencyBanner}
          </Link>
        </div>
      </div>

      {/* Main navigation bar */}
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <Link href="/" className="flex items-center gap-2">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-md bg-primary-dark text-sm font-semibold text-white">
            SS
          </span>
          <div>
            <span className="block text-xl font-semibold text-primary-dark">{t.brand}</span>
            <span className="block text-xs text-muted">
              {lang === 'hi' ? 'प्राथमिक स्वास्थ्य एवं रेफरल सेवा' : 'Primary Health & Referral Network'}
            </span>
          </div>
        </Link>

        <nav className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onToggleLang(lang === 'en' ? 'hi' : 'en')}
            className="min-h-11 rounded-md border border-border bg-canvas px-3 text-sm font-medium text-ink hover:bg-primary-soft"
          >
            {lang === 'en' ? 'हिंदी' : 'English'}
          </button>
          <Link
            href="/emergency"
            className={`inline-flex min-h-11 items-center rounded-md border px-3 text-sm font-medium ${
              pathname === '/emergency'
                ? 'border-status-urgent bg-status-urgent text-white'
                : 'border-status-urgent/40 bg-status-urgent-bg text-status-urgent'
            }`}
          >
            {t.nav.emergency}
          </Link>
          <Link
            href="/login"
            className={`inline-flex min-h-11 items-center rounded-md border px-3 text-sm font-medium ${
              pathname === '/login'
                ? 'border-primary-dark bg-primary-soft text-primary-dark'
                : 'border-border bg-surface text-ink hover:bg-canvas'
            }`}
          >
            {t.nav.login}
          </Link>
          <Link
            href="/register"
            className={`inline-flex min-h-11 items-center rounded-md px-4 text-sm font-medium ${
              pathname === '/register'
                ? 'bg-primary-dark text-white'
                : 'bg-primary text-white hover:bg-primary-dark'
            }`}
          >
            {t.nav.register}
          </Link>
        </nav>
      </div>
    </header>
  );
}
