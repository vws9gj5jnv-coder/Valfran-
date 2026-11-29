/** Configuration publique (disponible côté navigateur et serveur). */
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'http://127.0.0.1:54321';
export const SUPABASE_PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
export const DEMO_MODE = process.env.NEXT_PUBLIC_DEMO_MODE === 'true';

/** URL publique d'une photo de référence (bucket public request-photos). */
export function publicPhotoUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  return `${SUPABASE_URL}/storage/v1/object/public/request-photos/${path
    .split('/')
    .map(encodeURIComponent)
    .join('/')}`;
}
