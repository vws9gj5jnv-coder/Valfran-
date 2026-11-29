import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { signOut } from '@/app/actions';
import { Icon } from '@/components/Icon';
import { SpaceShell } from '@/components/space/SpaceShell';
import { getTodos } from '@/lib/data/member';
import { getViewer } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Mon espace' };

export default async function SpacePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const viewer = await getViewer();
  if (!viewer) redirect('/connexion?suite=/espace');
  const sp = await searchParams;
  const todos = await getTodos();
  return (
    <SpaceShell title={`Bonjour ${viewer.displayName}`} intro="Voici ce qui attend une action de votre part.">
      {sp['mot-de-passe'] === 'modifie' ? <p className="notice mb-6">Votre mot de passe a été modifié.</p> : null}
      {todos.length ? (
        <ol className="border-t-[1.5px] border-encre">
          {todos.map((t) => (
            <li key={t.key} className="border-b border-trait">
              <Link href={t.href} className="group flex items-center justify-between gap-4 py-4">
                <span className="min-w-0">
                  <span className={`block font-semibold ${t.urgent ? 'text-encre' : ''}`}>
                    {t.urgent ? <span className="mr-2 inline-block size-2 rounded-full bg-sapin align-middle" aria-hidden="true" /> : null}
                    {t.title}
                  </span>
                  <span className="block truncate text-sm text-encre-2">{t.detail}</span>
                </span>
                <Icon name="chevronRight" className="size-5 shrink-0 text-encre-3 group-hover:text-encre" />
              </Link>
            </li>
          ))}
        </ol>
      ) : (
        <div className="max-w-xl">
          <p className="font-display text-2xl font-bold">Rien à faire pour l’instant.</p>
          <p className="mt-2 text-encre-2">Publiez ce que vous cherchez, ou regardez qui cherche ce que vous avez.</p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link href="/proposer" className="btn btn-primary">
              J’ai un objet
            </Link>
            <Link href="/chercher" className="btn btn-secondary">
              Je cherche un objet
            </Link>
          </div>
        </div>
      )}

      <div className="mt-14 grid gap-x-10 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
        {[
          ['/espace/demandes', 'Mes demandes', 'Vos recherches publiées et les offres reçues.'],
          ['/espace/placard', 'Mon placard', 'Vos objets privés et leurs correspondances.'],
          ['/espace/offres', 'Mes offres', 'Les objets que vous avez proposés.'],
          ['/messages', 'Messages', 'Une conversation par offre.'],
          ['/espace/rendez-vous', 'Rendez-vous', 'Vos remises en main propre.'],
          ['/espace/profil', 'Profil et réglages', 'Nom affiché, commune, blocages.'],
        ].map(([href, title, text]) => (
          <Link key={href} href={href} className="group border-t border-trait pt-4">
            <span className="font-display text-xl font-bold group-hover:underline group-hover:decoration-1 group-hover:underline-offset-4">{title}</span>
            <span className="mt-1 block text-sm text-encre-2">{text}</span>
          </Link>
        ))}
      </div>

      {viewer.isAdmin ? (
        <p className="mt-10">
          <Link href="/admin" className="link font-semibold">
            Espace de modération
          </Link>
        </p>
      ) : null}

      <form action={signOut} className="mt-12">
        <button type="submit" className="inline-flex min-h-11 items-center gap-2 text-encre-2 hover:text-encre">
          <Icon name="logout" className="size-5" />
          Se déconnecter
        </button>
      </form>
    </SpaceShell>
  );
}
