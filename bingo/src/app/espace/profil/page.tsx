import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { signOut, unblockUser } from '@/app/actions';
import { Icon } from '@/components/Icon';
import { ProfileForm } from '@/components/space/ProfileForm';
import { SpaceShell } from '@/components/space/SpaceShell';
import { ActionButton } from '@/components/ui/ActionButton';
import { profilesByIds } from '@/lib/data/member';
import { getPlaceByInsee } from '@/lib/data/requests';
import { getServerSupabase, getViewer } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Profil et réglages' };

export default async function ProfilePage() {
  const viewer = await getViewer();
  if (!viewer) redirect('/connexion?suite=/espace/profil');
  const supabase = await getServerSupabase();
  const [{ data: profile }, { data: blocks }, place] = await Promise.all([
    supabase.from('profiles').select('bio').eq('id', viewer.id).maybeSingle(),
    supabase.from('blocks').select('blocked_id, created_at'),
    getPlaceByInsee(viewer.communeInsee),
  ]);
  const people = await profilesByIds((blocks ?? []).map((b) => b.blocked_id));
  return (
    <SpaceShell
      title="Profil et réglages"
      intro={
        <span>
          Connecté avec {viewer.email}.{' '}
          <Link href={`/membres/${viewer.id}`} className="link">
            Voir mon profil public
          </Link>
        </span>
      }
    >
      <ProfileForm initial={{ displayName: viewer.displayName, place, bio: profile?.bio ?? '' }} />

      <section className="mt-14 max-w-xl" aria-labelledby="securite">
        <h2 id="securite" className="font-display text-xl font-bold">
          Accès au compte
        </h2>
        <p className="mt-2 text-encre-2">Pour changer de mot de passe, recevez un lien par e-mail.</p>
        <Link href="/mot-de-passe-oublie" className="btn btn-secondary btn-sm mt-3">
          Changer de mot de passe
        </Link>
      </section>

      <section className="mt-14 max-w-xl" aria-labelledby="blocages">
        <h2 id="blocages" className="font-display text-xl font-bold">
          Membres bloqués
        </h2>
        <p className="mt-2 text-encre-2">Un membre bloqué ne peut plus vous faire d’offre ni vous écrire, et vous ne pouvez plus lui en faire.</p>
        {blocks?.length ? (
          <ul className="mt-3 divide-y divide-trait border-y border-trait">
            {blocks.map((b) => (
              <li key={b.blocked_id} className="flex items-center justify-between gap-3 py-3">
                <span>{people[b.blocked_id]?.display_name ?? 'Membre'}</span>
                <ActionButton action={unblockUser.bind(null, b.blocked_id)}>Débloquer</ActionButton>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-encre-3">Aucun membre bloqué.</p>
        )}
      </section>

      <form action={signOut} className="mt-14">
        <button type="submit" className="inline-flex min-h-11 items-center gap-2 text-encre-2 hover:text-encre">
          <Icon name="logout" className="size-5" />
          Se déconnecter
        </button>
      </form>
    </SpaceShell>
  );
}
