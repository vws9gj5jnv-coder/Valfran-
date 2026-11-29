import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { SpaceShell } from '@/components/space/SpaceShell';
import { offerStatus, StatusLine } from '@/components/ui/Status';
import { conditionLabel } from '@/lib/categories';
import { OFFER_COLUMNS, profilesByIds, type OfferRow } from '@/lib/data/member';
import { formatEuros, formatFreshness } from '@/lib/format';
import { getServerSupabase, getViewer } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Mes offres' };

export default async function MyOffersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const viewer = await getViewer();
  if (!viewer) redirect('/connexion?suite=/espace/offres');
  const sp = await searchParams;
  const tab = sp.vue === 'recues' ? 'recues' : 'envoyees';
  const supabase = await getServerSupabase();
  const column = tab === 'recues' ? 'buyer_id' : 'seller_id';
  const { data } = await supabase.from('offers').select(OFFER_COLUMNS).eq(column, viewer.id).order('created_at', { ascending: false });
  const offers = (data ?? []) as OfferRow[];
  const [{ data: requests }, { data: convs }, people] = await Promise.all([
    offers.length ? supabase.from('requests').select('id, title').in('id', [...new Set(offers.map((o) => o.request_id))]) : Promise.resolve({ data: [] as { id: string; title: string }[] }),
    offers.length ? supabase.from('conversations').select('id, offer_id').in('offer_id', offers.map((o) => o.id)) : Promise.resolve({ data: [] as { id: string; offer_id: string }[] }),
    profilesByIds(offers.map((o) => (tab === 'recues' ? o.seller_id : o.buyer_id))),
  ]);
  const titleOf = new Map((requests ?? []).map((r) => [r.id, r.title]));
  const convOf = new Map((convs ?? []).map((c) => [c.offer_id, c.id]));
  const order = (s: string) => ['accepted', 'pending', 'on_hold', 'completed', 'cancelled', 'declined', 'withdrawn'].indexOf(s);
  offers.sort((a, b) => order(a.status) - order(b.status));

  return (
    <SpaceShell title="Mes offres" intro="Statut et prochaine étape de chaque proposition.">
      <nav aria-label="Type d’offres" className="mb-6 flex gap-2">
        <Link href="/espace/offres" className="choice" aria-pressed={tab === 'envoyees'} aria-current={tab === 'envoyees' ? 'page' : undefined}>
          Envoyées
        </Link>
        <Link href="/espace/offres?vue=recues" className="choice" aria-pressed={tab === 'recues'} aria-current={tab === 'recues' ? 'page' : undefined}>
          Reçues
        </Link>
      </nav>
      {offers.length === 0 ? (
        <p className="text-encre-2">
          {tab === 'envoyees' ? 'Vous n’avez encore proposé aucun objet.' : 'Vous n’avez pas encore reçu d’offre.'}{' '}
          <Link href={tab === 'envoyees' ? '/proposer' : '/chercher'} className="link">
            {tab === 'envoyees' ? 'Voir qui cherche ce que vous avez' : 'Publier une recherche'}
          </Link>
        </p>
      ) : (
        <ul className="border-t-[1.5px] border-encre">
          {offers.map((o) => {
            const role = tab === 'recues' ? 'buyer' : 'seller';
            const who = people[role === 'buyer' ? o.seller_id : o.buyer_id]?.display_name ?? 'Membre';
            return (
              <li key={o.id} className="border-b border-trait">
                <Link href={convOf.get(o.id) ? `/messages/${convOf.get(o.id)}` : `/demandes/${o.request_id}`} className="group block py-5">
                  <p className="text-sm text-encre-3">
                    {role === 'seller' ? `Pour « ${titleOf.get(o.request_id) ?? 'une demande'} » de ${who}` : `De ${who}, pour « ${titleOf.get(o.request_id) ?? ''} »`} · {formatFreshness(o.created_at)}
                  </p>
                  <p className="mt-1 flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="font-display text-xl font-bold group-hover:underline group-hover:decoration-1 group-hover:underline-offset-4">{o.title}</span>
                    <span className="font-display text-xl font-extrabold tabular">{formatEuros(o.price_cents)}</span>
                  </p>
                  <p className="text-sm text-encre-2">{conditionLabel(o.condition)}</p>
                  <div className="mt-2">
                    <StatusLine {...offerStatus(o.status, role, o.status_reason)} />
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </SpaceShell>
  );
}
