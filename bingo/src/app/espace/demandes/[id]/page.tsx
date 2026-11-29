import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { cancelDeal, extendRequest, setRequestOpen } from '@/app/actions';
import { Icon } from '@/components/Icon';
import { AcceptOffer } from '@/components/offers/AcceptOffer';
import { SpaceShell } from '@/components/space/SpaceShell';
import { ActionButton } from '@/components/ui/ActionButton';
import { ShareButton } from '@/components/ui/ShareButton';
import { offerStatus, StatusLine } from '@/components/ui/Status';
import { conditionLabel, CONDITIONS } from '@/lib/categories';
import { getPublicProfile, getRequest, type PublicProfile } from '@/lib/data/requests';
import { OFFER_COLUMNS, signedOfferPhotos, type Appointment, type OfferRow } from '@/lib/data/member';
import { formatBudget, formatDateTime, formatEuros, formatFreshness, formatKm, formatRemaining, plural } from '@/lib/format';
import { explainParts, type Evaluation } from '@/lib/match';
import { requestTime } from '@/lib/clock';
import { getServerSupabase, getViewer } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Ma demande' };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> };

const CONDITION_RANK = Object.fromEntries(CONDITIONS.map((c, i) => [c.id, i]));

export default async function ManageRequestPage({ params, searchParams }: Props) {
  const { id } = await params;
  const sp = await searchParams;
  const viewer = await getViewer();
  if (!viewer) redirect(`/connexion?suite=/espace/demandes/${id}`);
  const r = await getRequest(id);
  if (!r || r.buyer_id !== viewer.id) notFound();

  const supabase = await getServerSupabase();
  const { data: offerRows } = await supabase.from('offers').select(OFFER_COLUMNS).eq('request_id', r.id).order('created_at', { ascending: false });
  const offers = (offerRows ?? []) as OfferRow[];
  const { data: convs } = await supabase.from('conversations').select('id, offer_id').eq('request_id', r.id);
  const convOf = new Map((convs ?? []).map((c) => [c.offer_id, c.id]));
  const photos = await signedOfferPhotos(offers.flatMap((o) => o.photo_paths ?? []));
  const sellers: Record<string, PublicProfile | null> = {};
  await Promise.all([...new Set(offers.map((o) => o.seller_id))].map(async (s) => (sellers[s] = await getPublicProfile(s))));
  const accepted = offers.find((o) => o.status === 'accepted') ?? null;
  let appointment: Appointment | null = null;
  if (accepted) {
    const { data } = await supabase.from('appointments').select('*').eq('offer_id', accepted.id).in('status', ['proposed', 'confirmed']).order('created_at', { ascending: false }).limit(1);
    appointment = (data?.[0] as Appointment) ?? null;
  }

  const sort = sp.tri === 'etat' || sp.tri === 'distance' ? sp.tri : 'prix';
  const active = offers
    .filter((o) => o.status === 'pending' || o.status === 'on_hold')
    .sort((a, b) =>
      sort === 'etat'
        ? (CONDITION_RANK[a.condition] ?? 9) - (CONDITION_RANK[b.condition] ?? 9)
        : sort === 'distance'
          ? (a.distance_km ?? 999) - (b.distance_km ?? 999)
          : a.price_cents - b.price_cents,
    );
  const past = offers.filter((o) => !['pending', 'on_hold', 'accepted'].includes(o.status));
  const remaining = formatRemaining(r.expires_at);
  const editable = r.status === 'open' || r.status === 'closed';

  return (
    <SpaceShell
      title={r.title}
      intro={
        <span>
          Budget {formatBudget(r.budget_cents)} · {r.commune_name} · publiée {formatFreshness(r.created_at)} · {remaining.expired ? 'terminée' : remaining.label.toLowerCase()}
        </span>
      }
      action={
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/demandes/${r.id}`} className="btn btn-quiet">
            Voir la fiche publique
          </Link>
          {editable ? (
            <Link href={`/espace/demandes/${r.id}/modifier`} className="btn btn-secondary btn-sm">
              <Icon name="edit" className="size-4" />
              Modifier
            </Link>
          ) : null}
        </div>
      }
    >
      {sp.modifiee ? <p className="notice mb-6">Modifications enregistrées. Les correspondances ont été recalculées.</p> : null}
      {(sp.prolongee || sp.rouverte) && !remaining.expired && r.status === 'open' ? (
        <p className="notice mb-6" role="status">
          {sp.rouverte ? 'Recherche rouverte' : 'Recherche prolongée'} : elle est visible {remaining.label.toLowerCase()}.
        </p>
      ) : null}

      {editable && (remaining.expired || remaining.soon || r.status === 'closed') ? (
        <div className="notice notice-warn mb-8 flex flex-wrap items-center justify-between gap-3">
          <p>{r.status === 'closed' ? 'Cette recherche est close.' : remaining.expired ? 'Votre recherche est terminée : elle n’apparaît plus.' : remaining.label + '.'}</p>
          <ActionButton
            action={extendRequest.bind(null, r.id, 30)}
            redirectTo={`/espace/demandes/${r.id}?${r.status === 'closed' ? 'rouverte' : 'prolongee'}=1`}
            className="btn btn-primary btn-sm"
          >
            {r.status === 'closed' ? 'Rouvrir pour 30 jours' : 'Prolonger de 30 jours'}
          </ActionButton>
        </div>
      ) : null}

      {accepted ? (
        <section aria-labelledby="reservee" className="mb-12 rounded-[3px] bg-papier p-5 shadow-[var(--shadow-papier)] md:p-6">
          <p className="kicker text-sapin">Offre acceptée · objet réservé</p>
          <h2 id="reservee" className="mt-2 font-display text-2xl font-bold">
            {accepted.title} · {formatEuros(accepted.price_cents)}
          </h2>
          <p className="mt-1 text-encre-2">
            Avec {sellers[accepted.seller_id]?.display_name ?? 'le vendeur'} ·{' '}
            {appointment
              ? appointment.status === 'confirmed'
                ? `Rendez-vous confirmé : ${formatDateTime(appointment.starts_at)}`
                : `Créneau proposé : ${formatDateTime(appointment.starts_at)}, en attente de réponse`
              : 'Aucun créneau convenu pour l’instant'}
          </p>
          <div className="mt-4 flex flex-wrap items-start gap-3">
            <Link href={`/messages/${convOf.get(accepted.id)}`} className="btn btn-primary">
              {appointment ? 'Ouvrir la conversation' : 'Convenir d’un créneau'}
            </Link>
            <ActionButton
              action={cancelDeal.bind(null, accepted.id, null)}
              className="btn btn-quiet"
              confirmLabel="Annuler la remise"
              confirmText="La demande et l’objet redeviendront disponibles."
            >
              Annuler la remise
            </ActionButton>
          </div>
        </section>
      ) : null}

      <section aria-labelledby="offres">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b-[1.5px] border-encre pb-3">
          <h2 id="offres" className="font-display text-2xl font-bold">
            {active.length ? plural(active.length, 'offre en cours', 'offres en cours') : 'Offres'}
          </h2>
          {active.length > 1 ? (
            <nav aria-label="Trier les offres" className="flex gap-2 text-sm">
              {[
                ['prix', 'Prix'],
                ['etat', 'État'],
                ['distance', 'Distance'],
              ].map(([k, l]) => (
                <Link key={k} href={`?tri=${k}`} scroll={false} className="choice !min-h-9 !px-3 !py-1" aria-current={sort === k ? 'true' : undefined}>
                  {l}
                </Link>
              ))}
            </nav>
          ) : null}
        </div>

        {active.length === 0 ? (
          <div className="py-6">
            <p className="text-encre-2">
              {accepted ? 'Les autres offres apparaîtront ici si la remise est annulée.' : 'Aucune offre pour l’instant. Les membres qui ont cet objet dans leur placard ont été prévenus.'}
            </p>
            {!accepted && r.status === 'open' ? <ShareButton title={`Recherché : ${r.title}`} className="btn btn-secondary btn-sm mt-4" /> : null}
          </div>
        ) : (
          <ul>
            {active.map((o) => {
              const seller = sellers[o.seller_id];
              const parts = explainParts(o.match as Evaluation, r.category).filter((p) => p.key !== 'condition');
              const st = offerStatus(o.status, 'buyer', o.status_reason);
              return (
                <li key={o.id} id={`offre-${o.id}`} className="border-b border-trait py-6">
                  <article className="grid gap-5 md:grid-cols-[13rem_1fr]">
                    <div>
                      {o.photo_paths?.length ? (
                        <div className="grid grid-cols-3 gap-1.5 md:grid-cols-2">
                          {o.photo_paths.slice(0, 4).map((p, i) =>
                            photos[p] ? (
                              <a key={p} href={photos[p]} target="_blank" rel="noreferrer" className={`block overflow-hidden rounded-[2px] bg-creme ${i === 0 ? 'col-span-3 md:col-span-2' : ''}`}>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={photos[p]} alt={`Photo de l’objet proposé par ${seller?.display_name ?? 'le vendeur'}`} className="aspect-[4/3] w-full object-cover" />
                              </a>
                            ) : null,
                          )}
                        </div>
                      ) : (
                        <div className="flex aspect-[4/3] items-center justify-center rounded-[2px] bg-creme text-sm text-encre-3">Sans photo</div>
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                        <h3 className="font-display text-xl font-bold leading-tight">{o.title}</h3>
                        <p className="font-display text-3xl font-extrabold tabular">{formatEuros(o.price_cents)}</p>
                      </div>
                      <p className="mt-1 text-encre-2">
                        {conditionLabel(o.condition)}
                        {o.reference ? ` · réf. ${o.reference}` : ''}
                        {o.distance_km != null ? ` · ${formatKm(o.distance_km)}` : ''}
                      </p>
                      {parts.length ? (
                        <p className="mt-2 text-sm">
                          {parts.map((p, i) => (
                            <span key={p.key}>
                              {i ? ' · ' : ''}
                              <span className={p.tone === 'ok' ? 'font-semibold text-sapin' : p.tone === 'check' ? 'text-ocre' : p.tone === 'warn' ? 'text-brique' : 'text-encre-2'}>{p.label}</span>
                            </span>
                          ))}
                        </p>
                      ) : null}
                      {o.message ? <p className="mt-3 whitespace-pre-line border-l-2 border-trait pl-3 text-encre-2">« {o.message} »</p> : null}
                      <p className="mt-3 text-sm text-encre-2">
                        <Link href={`/membres/${o.seller_id}`} className="font-semibold text-encre underline-offset-2 hover:underline">
                          {seller?.display_name ?? 'Vendeur'}
                        </Link>
                        {seller ? ` · ${plural(seller.deals_count, 'remise', 'remises')} · ${seller.rating_count ? `${String(seller.rating_avg).replace('.', ',')}/5` : 'pas encore d’avis'}` : ''} · offre{' '}
                        {formatFreshness(o.created_at)}
                      </p>
                      <div className="mt-3">
                        <StatusLine {...st} />
                      </div>
                      <div className="mt-4 flex flex-col gap-4">
                        {o.status === 'pending' && r.status === 'open' && !remaining.expired ? (
                          <AcceptOffer offerId={o.id} slots={o.proposed_slots ?? []} sellerName={seller?.display_name ?? 'le vendeur'} now={requestTime()} />
                        ) : null}
                        <Link href={`/messages/${convOf.get(o.id)}`} className="inline-flex min-h-11 items-center gap-2 self-start font-medium underline decoration-1 underline-offset-4">
                          <Icon name="message" className="size-5" />
                          Écrire à {seller?.display_name ?? 'ce vendeur'}
                        </Link>
                      </div>
                    </div>
                  </article>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {past.length ? (
        <section className="mt-12" aria-labelledby="historique">
          <h2 id="historique" className="kicker text-encre-3">
            Historique
          </h2>
          <ul className="mt-3 divide-y divide-trait border-y border-trait">
            {past.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <span>
                  {o.title} · {formatEuros(o.price_cents)} · {sellers[o.seller_id]?.display_name}
                </span>
                <StatusLine {...offerStatus(o.status, 'buyer', o.status_reason)} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {editable ? (
        <div className="mt-12 rule pt-6">
          {r.status === 'open' ? (
            <ActionButton action={setRequestOpen.bind(null, r.id, false)} className="btn btn-quiet" confirmLabel="Clore la recherche" confirmText="Elle ne sera plus visible.">
              Clore cette recherche
            </ActionButton>
          ) : (
            <ActionButton action={setRequestOpen.bind(null, r.id, true)} className="btn btn-secondary btn-sm">
              Rouvrir cette recherche
            </ActionButton>
          )}
        </div>
      ) : null}
    </SpaceShell>
  );
}
