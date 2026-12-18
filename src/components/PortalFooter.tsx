import React from 'react';
import Link from 'next/link';
import { BRAND } from '@/lib/brand';
import type { Language } from '@/types/database';
import { BrandLogo } from '@/components/BrandLogo';

export function PortalFooter({ lang = 'en' }: { lang?: Language }) {
  const isHi = lang === 'hi';
  return (
    <footer
      id="accessibility"
      className="mt-12 border-t border-border bg-primary-dark px-4 py-6 text-sm text-white"
    >
      <div className="mx-auto flex max-w-5xl flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <BrandLogo size={28} />
          <div>
            <p className="font-serif text-base font-semibold text-white">
              {isHi ? BRAND.hi : BRAND.en}
            </p>
            <p className="text-xs text-primary-soft">
              {isHi
                ? 'केवल डेमो डेटा — काल्पनिक ग्रामीण स्वास्थ्य रिकॉर्ड · सार्वजनिक पृष्ठ WCAG 2.1 AA पर जांचे गए'
                : 'Demo data only — fictional village health records · Tested against WCAG 2.1 AA on public pages'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs text-primary-soft">
          <Link href="/emergency" className="underline hover:text-white">
            {isHi ? 'सहायता एवं आपातकाल (108 / 112)' : 'Help & Emergency (108 / 112)'}
          </Link>
          <Link href="/login" className="underline hover:text-white">
            {isHi ? 'पोर्टल सहायता' : 'Portal Access'}
          </Link>
          <span>
            {isHi
              ? 'संपर्क: प्राथमिक स्वास्थ्य सहायता डेस्क 104 (उदाहरण)'
              : 'Contact: Primary Health Desk 104 (example)'}
          </span>
        </div>
      </div>
    </footer>
  );
}
