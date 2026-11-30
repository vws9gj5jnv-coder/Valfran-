import type { NextConfig } from 'next';
import path from 'node:path';

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // Caméra et géolocalisation : uniquement sur ce site, et seulement quand la personne le demande.
  { key: 'Permissions-Policy', value: 'camera=(self), geolocation=(self), microphone=(), payment=(), usb=()' },
];

// Le serveur de développement refuse par défaut les autres appareils : on autorise l'adresse
// choisie pour tester sur un téléphone (npm run env:local -- --reseau).
const siteHost = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SITE_URL ?? '').hostname;
  } catch {
    return '';
  }
})();

const nextConfig: NextConfig = {
  poweredByHeader: false,
  allowedDevOrigins: siteHost && siteHost !== 'localhost' ? [siteHost] : [],
  // Le dépôt contient un autre projet à la racine : Bingo vit dans ce dossier.
  turbopack: { root: path.join(__dirname) },
  images: {
    qualities: [70, 80, 90],
    formats: ['image/avif', 'image/webp'],
  },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default nextConfig;
