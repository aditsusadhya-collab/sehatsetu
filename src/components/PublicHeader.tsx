'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { Language } from '@/types/database';
import { getCopy } from '@/lib/i18n';
import { Icon } from '@/components/Icon';
import { useMotionSettings } from '@/components/motion/MotionProvider';

interface PublicHeaderProps {
  lang: Language;
  onToggleLang: (next: Language) => void;
}

export function PublicHeader({ lang, onToggleLang }: PublicHeaderProps) {
  const t = getCopy(lang);
  const pathname = usePathname();
  const { lowData, toggleLowData } = useMotionSettings();

  return (
    <header className="border-b border-border bg-surface">
      {/* Accent civic rule */}
      <div className="h-1 w-full bg-gov-saffron" />

      {/* Civic utility bar */}
      <div className="bg-primary-dark px-4 py-2 text-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 text-sm">
          <span className="inline-flex items-center gap-2">
            <Icon name="hospital" size={16} />
            <span>
              {lang === 'hi'
                ? 'ग्रामीण निरंतर स्वास्थ्य सेवा पोर्टल · हर 15 दिन डॉक्टर परामर्श'
                : 'Rural Continuity-of-Care Portal · 15-Day Doctor Visit Network'}
            </span>
          </span>
          <Link
            href="/emergency"
            className="inline-flex items-center gap-1.5 font-medium underline text-white"
          >
            <Icon name="ambulance" size={16} />
            <span>{t.emergencyBanner}</span>
          </Link>
        </div>
      </div>

      {/* Main navigation bar */}
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <Link href="/" className="flex items-center gap-2.5">
          <svg
            viewBox="0 0 36 36"
            className="h-9 w-9 shrink-0"
            aria-hidden="true"
          >
            <rect width="36" height="36" rx="6" fill="#3C4818" />
            <rect x="3" y="3" width="30" height="30" rx="4" fill="none" stroke="#D9730D" strokeWidth="1.5" />
            <path d="M15 9h6v6h6v6h-6v6h-6v-6H9v-6h6z" fill="#FBF8F0" />
          </svg>
          <div>
            <span className="block font-serif text-xl font-bold text-primary-dark">{t.brand}</span>
            <span className="block text-xs text-muted">
              {lang === 'hi' ? 'प्राथमिक स्वास्थ्य एवं रेफरल सेवा' : 'Primary Health & Referral Network'}
            </span>
          </div>
        </Link>

        <nav aria-label="Primary navigation" className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={toggleLowData}
            aria-pressed={lowData}
            className="inline-flex min-h-11 items-center rounded border border-border-strong bg-surface px-2.5 text-xs font-medium text-muted hover:bg-canvas"
          >
            {lowData ? 'Low Data: On' : 'Low Data: Off'}
          </button>
          <button
            type="button"
            onClick={() => onToggleLang(lang === 'en' ? 'hi' : 'en')}
            className="inline-flex min-h-11 items-center gap-1.5 rounded border border-border-strong bg-canvas px-3 text-sm font-medium text-ink hover:bg-primary-soft"
          >
            <Icon name="translate" size={16} />
            <span>{lang === 'en' ? 'हिंदी' : 'English'}</span>
          </button>
          <Link
            href="/emergency"
            className={`inline-flex min-h-11 items-center gap-1.5 rounded border px-3 text-sm font-medium ${
              pathname === '/emergency'
                ? 'border-status-urgent bg-status-urgent text-white'
                : 'border-status-urgent/40 bg-status-urgent-bg text-status-urgent'
            }`}
          >
            <Icon name="urgent" size={16} />
            <span>{t.nav.emergency}</span>
          </Link>
          <Link
            href="/login"
            className={`inline-flex min-h-11 items-center rounded border px-3 text-sm font-medium ${
              pathname === '/login'
                ? 'border-primary-dark bg-primary-soft text-primary-dark'
                : 'border-border-strong bg-surface text-ink hover:bg-canvas'
            }`}
          >
            {t.nav.login}
          </Link>
          <Link
            href="/register"
            className={`inline-flex min-h-11 items-center rounded px-4 text-sm font-medium ${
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
