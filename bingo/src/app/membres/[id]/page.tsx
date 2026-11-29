import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { blockUser, unblockUser } from '@/app/actions';
import { Icon } from '@/components/Icon';
import { RequestEntry } from '@/components/requests/RequestEntry';
import { ActionButton } from '@/components/ui/ActionButton';
import { BackLink } from '@/components/ui/BackLink';
import { ReportButton } from '@/components/ui/ReportButton';
import { getPublicProfile, searchRequests, type RequestSummary } from '@/lib/data/requests';
import { formatFreshness, formatMonthYear, plural } from '@/lib/format';
import { getServerSupabase, getViewer } from '@/lib/supabase/server';

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const p = /^[0-9a-f-]{36}$/i.test(id) ? await getPublicProfile(id) : null;
  return { title: p ? `${p.display_name}, membre Bingo` : 'Membre introuvable', robots: { index: false } };
}

export default async function MemberPage({ params }: Props) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [p, viewer] = await Promise.all([getPublicProfile(id), getViewer()]);
  if (!p) notFound();
  if (p.suspended) {
    return (
      <div className="container-page max-w-2xl pb-16 pt-10">
        <h1 className="font-display text-3xl font-bold">Ce profil n’est plus disponible</h1>
        <p className="mt-3 text-encre-2">Ce compte a été suspendu par la modération.</p>
      </div>
    );
  }
  const supabase = await getServerSupabase();
  const [{ data: reviews }, { data: openRequests }, blocked] = await Promise.all([
    supabase.from('reviews').select('id, rating, comment, created_at, author_id').eq('target_id', id).order('created_at', { ascending: false }).limit(10),
    supabase.from('requests').select('id, category, title, brand, reference, budget_cents, commune_name, department, photo_path, created_at, expires_at, buyer_id').eq('buyer_id', id).eq('status', 'open').gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(6),
    viewer && viewer.id !== id ? supabase.from('blocks').select('blocked_id').eq('blocker_id', viewer.id).eq('blocked_id', id) : Promise.resolve({ data: [] }),
  ]);
  const authors = reviews?.length ? await supabase.from('profiles').select('id, display_name').in('id', reviews.map((r) => r.author_id)) : { data: [] };
  const nameOf = new Map((authors.data ?? []).map((a) => [a.id, a.display_name]));
  const isBlocked = Boolean(blocked.data?.length);
  void searchRequests;

  return (
    <div className="container-page max-w-4xl pb-16 pt-4 md:pt-6">
      <BackLink fallback="/explorer" label="Retour" />
      <div className="mt-6 flex items-center gap-5">
        <span className="inline-flex size-16 items-center justify-center rounded-full bg-encre font-display text-2xl font-bold text-papier" aria-hidden="true">
          {p.display_name.charAt(0).toUpperCase()}
        </span>
        <div>
          <h1 className="font-display text-[2.25rem] font-extrabold leading-none tracking-[-0.03em]">{p.display_name}</h1>
          <p className="mt-1 text-encre-2">{[p.commune_name ? `${p.commune_name}${p.department ? ` (${p.department})` : ''}` : null, `membre depuis ${formatMonthYear(p.member_since)}`].filter(Boolean).join(' · ')}</p>
        </div>
      </div>
      <dl className="mt-8 grid grid-cols-2 gap-6 border-y-[1.5px] border-encre py-5 sm:grid-cols-3">
        <div>
          <dt className="text-sm text-encre-3">Remises effectuées</dt>
          <dd className="font-display text-3xl font-extrabold tabular">{p.deals_count}</dd>
        </div>
        <div>
          <dt className="text-sm text-encre-3">Avis</dt>
          <dd className="font-display text-3xl font-extrabold tabular">
            {p.rating_count ? `${String(p.rating_avg).replace('.', ',')}/5` : '—'}
            <span className="ml-2 align-middle font-sans text-sm font-normal text-encre-3">{p.rating_count ? plural(p.rating_count, 'avis', 'avis') : 'aucun'}</span>
          </dd>
        </div>
      </dl>
      {p.bio ? <p className="mt-6 max-w-2xl leading-relaxed">{p.bio}</p> : null}

      {openRequests?.length ? (
        <section className="mt-12" aria-labelledby="recherches">
          <h2 id="recherches" className="font-display text-2xl font-bold">
            Recherche en ce moment
          </h2>
          <div className="mt-4 columns-1 gap-10 md:columns-2 [column-rule:1px_solid_var(--color-trait)]">
            {(openRequests as unknown as RequestSummary[]).map((r) => (
              <RequestEntry key={r.id} r={{ ...r, buyer_name: p.display_name, distance_km: null }} showDistance={false} />
            ))}
          </div>
        </section>
      ) : null}

      <section className="mt-12" aria-labelledby="avis">
        <h2 id="avis" className="font-display text-2xl font-bold">
          Avis reçus
        </h2>
        {reviews?.length ? (
          <ul className="mt-4 divide-y divide-trait border-y border-trait">
            {reviews.map((r) => (
              <li key={r.id} className="py-4">
                <p className="font-semibold tabular">
                  {r.rating}/5 <span className="font-normal text-encre-3">· {nameOf.get(r.author_id) ?? 'Membre'} · {formatFreshness(r.created_at)}</span>
                </p>
                {r.comment ? <p className="mt-1 text-encre-2">{r.comment}</p> : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-encre-2">Pas encore d’avis. Les avis sont laissés après une remise terminée.</p>
        )}
      </section>

      {viewer && viewer.id !== id ? (
        <div className="mt-12 flex flex-wrap gap-x-6 rule pt-6">
          {isBlocked ? (
            <ActionButton action={unblockUser.bind(null, id)} className="inline-flex min-h-11 items-center gap-2 text-sm text-encre-2">
              Débloquer {p.display_name}
            </ActionButton>
          ) : (
            <ActionButton action={blockUser.bind(null, id)} className="inline-flex min-h-11 items-center gap-2 text-sm text-encre-3 hover:text-encre" confirmLabel="Bloquer" confirmText={`Bloquer ${p.display_name} ?`}>
              <Icon name="ban" className="size-4" />
              Bloquer ce membre
            </ActionButton>
          )}
          <ReportButton targetType="profile" targetId={id} signedIn label="Signaler ce profil" />
        </div>
      ) : null}
    </div>
  );
}
