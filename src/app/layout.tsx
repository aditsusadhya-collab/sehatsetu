import type { Metadata } from 'next';
import Link from 'next/link';
import { DM_Mono, Hind, Lora, Tiro_Devanagari_Hindi } from 'next/font/google';
import { BRAND } from '@/lib/brand';
import { isDemoModeEnabled, logDemoModeStartupWarningOnce } from '@/lib/demo-accounts';
import { MotionProvider } from '@/components/motion/MotionProvider';
import { ServiceWorkerRegister } from '@/components/ServiceWorkerRegister';
import './globals.css';

export const dynamic = 'force-dynamic';

const hind = Hind({
  subsets: ['latin', 'devanagari'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-body',
  display: 'swap',
});

const lora = Lora({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-serif',
  display: 'swap',
});

const tiroDevanagari = Tiro_Devanagari_Hindi({
  subsets: ['devanagari'],
  weight: ['400'],
  variable: '--font-serif-hi',
  display: 'swap',
});

const dmMono = DM_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: `${BRAND.en} — Rural Continuity of Care`,
  description: BRAND.description,
  icons: {
    icon: '/icon.svg',
    apple: '/logo.svg',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const demoMode = isDemoModeEnabled();
  if (demoMode) {
    logDemoModeStartupWarningOnce();
  }

  return (
    <html
      lang="en"
      className={`${hind.variable} ${lora.variable} ${tiroDevanagari.variable} ${dmMono.variable}`}
    >
      <body className="font-sans text-base text-ink bg-canvas">
        {demoMode && (
          <div
            role="status"
            className="border-b border-status-warn/40 bg-status-warn-bg px-4 py-1.5 text-center text-xs font-medium text-status-warn"
          >
            <span>DEMO MODE: one-click login is enabled (fictional accounts only) · </span>
            <Link href="/login#demo-picker" className="underline hover:text-ink">
              Open demo picker
            </Link>
          </div>
        )}
        <MotionProvider>{children}</MotionProvider>
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
