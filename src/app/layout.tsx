import type { Metadata } from 'next';
import { Source_Sans_3, Noto_Sans_Devanagari } from 'next/font/google';
import { ServiceWorkerRegister } from '@/components/ServiceWorkerRegister';
import './globals.css';

export const dynamic = 'force-dynamic';

const sourceSans = Source_Sans_3({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-source-sans',
  display: 'swap',
});

const devanagari = Noto_Sans_Devanagari({
  subsets: ['devanagari'],
  weight: ['400', '500', '600'],
  variable: '--font-devanagari',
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
    <html lang="en" className={`${sourceSans.variable} ${devanagari.variable}`}>
      <body className="font-sans text-base text-ink bg-canvas">
        {children}
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
