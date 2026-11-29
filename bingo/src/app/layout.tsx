import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { BottomNav } from '@/components/layout/BottomNav';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { SiteHeader } from '@/components/layout/SiteHeader';
import { getCounters } from '@/lib/data/counters';
import { DEMO_MODE, SITE_URL } from '@/lib/env';
import { getViewer } from '@/lib/supabase/server';
import './globals.css';

const bricolage = localFont({
  src: '../fonts/BricolageGrotesque-latin.woff2',
  variable: '--font-bricolage',
  weight: '200 800',
  display: 'swap',
  preload: true,
});

const instrument = localFont({
  src: [
    { path: '../fonts/InstrumentSans-latin.woff2', style: 'normal', weight: '400 700' },
    { path: '../fonts/InstrumentSans-latin-italic.woff2', style: 'italic', weight: '400 700' },
  ],
  variable: '--font-instrument',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'Bingo — Qui cherche ce que vous avez ?',
    template: '%s · Bingo',
  },
  description: 'Découvrez les objets recherchés près de chez vous et proposez le vôtre. Outillage, musique, vêtements, photo, maison.',
  applicationName: 'Bingo',
  openGraph: {
    type: 'website',
    locale: 'fr_FR',
    siteName: 'Bingo',
    title: 'Bingo — Qui cherche ce que vous avez ?',
    description: 'Découvrez les objets recherchés près de chez vous et proposez le vôtre.',
  },
  formatDetection: { telephone: false, address: false, email: false },
};

export const viewport: Viewport = {
  themeColor: '#f5f0e6',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const viewer = await getViewer();
  const counters = await getCounters();
  return (
    <html lang="fr" className={`${bricolage.variable} ${instrument.variable}`}>
      <body className="min-h-dvh pb-nav">
        <a href="#contenu" className="skip-link">
          Aller au contenu
        </a>
        {DEMO_MODE ? (
          <div className="bg-encre text-papier">
            <p className="container-page py-1.5 text-center text-[0.8125rem]">
              Environnement de démonstration : les membres et les annonces sont fictifs.
            </p>
          </div>
        ) : null}
        {viewer?.suspended ? (
          <div className="bg-brique text-papier">
            <p className="container-page py-2 text-center text-sm">
              Votre compte est suspendu par la modération : vous pouvez consulter vos échanges, mais plus publier ni proposer d’objet.
            </p>
          </div>
        ) : null}
        <SiteHeader viewer={viewer} counters={counters} />
        <main id="contenu">{children}</main>
        <SiteFooter />
        <BottomNav unreadMessages={counters?.messages ?? 0} />
      </body>
    </html>
  );
}
