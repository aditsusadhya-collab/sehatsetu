import type { Metadata } from 'next';
import { IBM_Plex_Mono, Noto_Sans, Noto_Sans_Devanagari, Source_Serif_4 } from 'next/font/google';
import { MotionProvider } from '@/components/motion/MotionProvider';
import { ServiceWorkerRegister } from '@/components/ServiceWorkerRegister';
import './globals.css';

export const dynamic = 'force-dynamic';

const notoSans = Noto_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-body',
  display: 'swap',
});

const devanagari = Noto_Sans_Devanagari({
  subsets: ['devanagari'],
  weight: ['400', '500', '600'],
  variable: '--font-devanagari',
  display: 'swap',
});

const sourceSerif = Source_Serif_4({
  subsets: ['latin'],
  weight: ['600', '700'],
  variable: '--font-serif',
  display: 'swap',
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'SehatSetu — Rural Continuity of Care',
  description:
    'Continuity of care platform connecting rural patients, health workers, visiting doctors, and local pharmacies.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${notoSans.variable} ${devanagari.variable} ${sourceSerif.variable} ${ibmPlexMono.variable}`}
    >
      <body className="font-sans text-base text-ink bg-canvas">
        <MotionProvider>{children}</MotionProvider>
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
