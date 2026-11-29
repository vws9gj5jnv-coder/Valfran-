import 'server-only';

import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '@/lib/env';

/** Client Supabase côté serveur : agit avec la session de la personne (RLS appliquée). */
export async function getServerSupabase() {
  const cookieStore = await cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Appel depuis un composant serveur : le proxy se charge de rafraîchir la session.
        }
      },
    },
  });
}

export type Viewer = {
  id: string;
  email: string | null;
  displayName: string;
  communeInsee: string | null;
  communeName: string | null;
  department: string | null;
  isAdmin: boolean;
  suspended: boolean;
};

/** Membre connecté (ou null), mis en cache pour la durée de la requête. */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const supabase = await getServerSupabase();
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user) return null;
  const [{ data: profile }, { data: isAdmin }, { data: suspended }] = await Promise.all([
    supabase.from('profiles').select('display_name, commune_insee, commune_name, department').eq('id', user.id).maybeSingle(),
    supabase.rpc('is_admin'),
    supabase.rpc('is_suspended', { p_user: user.id }),
  ]);
  return {
    id: user.id,
    email: user.email ?? null,
    displayName: profile?.display_name ?? 'Membre',
    communeInsee: profile?.commune_insee ?? null,
    communeName: profile?.commune_name ?? null,
    department: profile?.department ?? null,
    isAdmin: Boolean(isAdmin),
    suspended: Boolean(suspended),
  };
});
