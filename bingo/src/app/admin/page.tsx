import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { adminLiftSuspension, adminResolveReport } from '@/app/actions';
import { ActionButton } from '@/components/ui/ActionButton';
import { profilesByIds } from '@/lib/data/member';
import { formatFreshness } from '@/lib/format';
import { getServerSupabase, getViewer } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Modération', robots: { index: false } };

const REASONS: Record<string, string> = {
  arnaque: 'Arnaque',
  objet_interdit: 'Objet interdit',
  contenu_inapproprie: 'Contenu inapproprié',
  harcelement: 'Harcèlement',
  faux_profil: 'Faux profil',
  autre: 'Autre',
};
const TYPES: Record<string, string> = { request: 'Demande', offer: 'Offre', message: 'Message', profile: 'Profil' };

type Report = {
  id: string;
  reporter_id: string | null;
  target_type: string;
  target_id: string;
  target_user_id: string | null;
  reason: string;
  details: string | null;
  snapshot: Record<string, unknown>;
  status: string;
  resolution: string | null;
  created_at: string;
  handled_at: string | null;
};

export default async function AdminPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const viewer = await getViewer();
  if (!viewer) redirect('/connexion?suite=/admin');
  if (!viewer.isAdmin) notFound();
  const sp = await searchParams;
  const view = sp.vue === 'traites' ? 'traites' : 'ouverts';
  const supabase = await getServerSupabase();
  const [{ data }, { data: suspensions }] = await Promise.all([
    supabase
      .from('reports')
      .select('*')
      .in('status', view === 'ouverts' ? ['open'] : ['resolved', 'dismissed'])
      .order('created_at', { ascending: view === 'ouverts' })
      .limit(100),
    supabase.from('suspensions').select('user_id, reason, created_at'),
  ]);
  const reports = (data ?? []) as Report[];
  const people = await profilesByIds([...reports.flatMap((r) => [r.reporter_id ?? '', r.target_user_id ?? '']), ...(suspensions ?? []).map((s) => s.user_id)]);

  return (
    <div className="container-page pb-16 pt-6 md:pt-10">
      <h1 className="font-display text-[2.25rem] font-extrabold leading-none tracking-[-0.03em]">Modération</h1>
      <p className="mt-2 text-encre-2">Les signalements conservent une copie du contenu au moment du signalement.</p>
      <nav className="mt-6 flex gap-2" aria-label="Filtre">
        <Link href="/admin" className="choice" aria-current={view === 'ouverts' ? 'page' : undefined}>
          À traiter
        </Link>
        <Link href="/admin?vue=traites" className="choice" aria-current={view === 'traites' ? 'page' : undefined}>
          Traités
        </Link>
      </nav>

      {reports.length === 0 ? (
        <p className="mt-8 text-encre-2">{view === 'ouverts' ? 'Aucun signalement à traiter.' : 'Aucun signalement traité.'}</p>
      ) : (
        <ul className="mt-6 border-t-[1.5px] border-encre">
          {reports.map((r) => {
            const snap = r.snapshot as Record<string, string | number | null>;
            const target = r.target_user_id ? people[r.target_user_id]?.display_name : null;
            return (
              <li key={r.id} className="border-b border-trait py-6">
                <p className="text-sm text-encre-3">
                  {TYPES[r.target_type]} · {REASONS[r.reason] ?? r.reason} · signalé par {people[r.reporter_id ?? '']?.display_name ?? 'un membre'} · {formatFreshness(r.created_at)}
                </p>
                <div className="mt-2 rounded-md bg-papier p-4">
                  {snap.title ? <p className="font-semibold">{String(snap.title)}</p> : null}
                  {snap.body ? <p className="whitespace-pre-line">{String(snap.body)}</p> : null}
                  {snap.description ? <p className="mt-1 whitespace-pre-line text-encre-2">{String(snap.description)}</p> : null}
                  {snap.message ? <p className="mt-1 whitespace-pre-line text-encre-2">{String(snap.message)}</p> : null}
                  {snap.bio ? <p className="mt-1 text-encre-2">{String(snap.bio)}</p> : null}
                  <p className="mt-2 text-sm text-encre-3">Membre concerné : {target ?? String(snap.author ?? snap.display_name ?? '—')}</p>
                </div>
                {r.details ? <p className="mt-2 text-sm">Précisions : {r.details}</p> : null}
                {r.target_type === 'request' ? (
                  <Link href={`/demandes/${r.target_id}`} className="link mt-2 inline-block text-sm">
                    Voir la demande
                  </Link>
                ) : null}
                {r.status === 'open' ? (
                  <div className="mt-4 flex flex-wrap items-start gap-2">
                    <ActionButton action={adminResolveReport.bind(null, r.id, 'remove_content', '')} className="btn btn-primary btn-sm" confirmLabel="Retirer le contenu">
                      Retirer le contenu
                    </ActionButton>
                    {r.target_user_id ? (
                      <ActionButton action={adminResolveReport.bind(null, r.id, 'suspend_user', `Signalement : ${REASONS[r.reason] ?? r.reason}`)} className="btn btn-danger btn-sm" confirmLabel="Suspendre le membre" confirmText="Ses demandes seront closes et ses offres retirées.">
                        Suspendre le membre
                      </ActionButton>
                    ) : null}
                    <ActionButton action={adminResolveReport.bind(null, r.id, 'dismiss', 'Sans suite')} className="btn btn-quiet btn-sm">
                      Classer sans suite
                    </ActionButton>
                  </div>
                ) : (
                  <p className="mt-3 text-sm font-medium text-encre-2">
                    {r.status === 'dismissed' ? 'Classé sans suite' : 'Traité'} : {r.resolution}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <section className="mt-14" aria-labelledby="suspensions">
        <h2 id="suspensions" className="font-display text-2xl font-bold">
          Comptes suspendus
        </h2>
        {suspensions?.length ? (
          <ul className="mt-4 divide-y divide-trait border-y border-trait">
            {suspensions.map((s) => (
              <li key={s.user_id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span>
                  {people[s.user_id]?.display_name ?? 'Membre'} · {s.reason} · {formatFreshness(s.created_at)}
                </span>
                <ActionButton action={adminLiftSuspension.bind(null, s.user_id)}>Lever la suspension</ActionButton>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-encre-2">Aucun compte suspendu.</p>
        )}
      </section>
    </div>
  );
}
