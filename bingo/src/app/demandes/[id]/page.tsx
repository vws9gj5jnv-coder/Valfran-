import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Icon } from '@/components/Icon';
import { BuyerCard } from '@/components/requests/BuyerCard';
import { CriteriaList } from '@/components/requests/CriteriaList';
import { BackLink } from '@/components/ui/BackLink';
import { ReportButton } from '@/components/ui/ReportButton';
import { ShareButton } from '@/components/ui/ShareButton';
import { availabilityLabel, categoryLabel } from '@/lib/categories';
import { getPublicProfile, getRequest, getVisitorPlace } from '@/lib/data/requests';
import { publicPhotoUrl } from '@/lib/env';
import { formatBudget, formatDistance, formatFreshness, formatRemaining, formatShortDate } from '@/lib/format';
import { distanceKm } from '@/lib/geo';
import { getServerSupabase, getViewer } from '@/lib/supabase/server';

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const r = await getRequest(id);
  if (!r) return { title: 'Demande introuvable' };
  return {
    title: `Recherché : ${r.title} à ${r.commune_name}`,
    description: `${formatBudget(r.budget_cents)} · ${r.commune_name} (${r.department}). Vous avez cet objet ? Proposez-le sur Bingo.`,
  };
}

export default async function RequestPage({ params, searchParams }: Props) {
  const { id } = await params;
  const sp = await searchParams;
  const r = await getRequest(id);
  if (!r) notFound();

  const [viewer, buyer, place] = await Promise.all([getViewer(), getPublicProfile(r.buyer_id), getVisitorPlace()]);
  const isOwner = viewer?.id === r.buyer_id;
  const remaining = formatRemaining(r.expires_at);
  const open = r.status === 'open' && !remaining.expired;
  const distance = place ? distanceKm(place.lat, place.lon, r.lat, r.lon) : null;
  const photo = publicPhotoUrl(r.photo_path);
  const closetItem = typeof sp.objet === 'string' && /^[0-9a-f-]{36}$/i.test(sp.objet) ? sp.objet : null;
  const offerHref = `/demandes/${r.id}/offre${closetItem ? `?objet=${closetItem}` : ''}`;

  let myOffer: { id: string; status: string } | null = null;
  let offersCount = 0;
  if (viewer) {
    const supabase = await getServerSupabase();
    if (isOwner) {
      const { count } = await supabase.from('offers').select('id', { count: 'exact', head: true }).eq('request_id', r.id).in('status', ['pending', 'on_hold', 'accepted']);
      offersCount = count ?? 0;
    } else {
      const { data } = await supabase
        .from('offers')
        .select('id, status')
        .eq('request_id', r.id)
        .eq('seller_id', viewer.id)
        .in('status', ['pending', 'on_hold', 'accepted', 'completed'])
        .maybeSingle();
      myOffer = data;
    }
  }

  const statusNotice =
    r.status === 'fulfilled'
      ? { tone: 'notice', text: 'Bingo ! Cette demande a trouvé son objet.' }
      : r.status === 'reserved'
        ? { tone: 'notice', text: 'Un objet est réservé pour cette demande. Elle redeviendra visible si la remise est annulée.' }
        : r.status === 'closed'
          ? { tone: 'notice notice-warn', text: 'L’acheteur a clos cette recherche.' }
          : r.status === 'removed'
            ? { tone: 'notice notice-error', text: 'Cette demande a été retirée par la modération.' }
            : remaining.expired
              ? { tone: 'notice notice-warn', text: `Cette recherche est terminée depuis le ${formatShortDate(r.expires_at)}.` }
              : null;

  const facts: [string, string][] = [
    ['Commune', `${r.commune_name} (${r.department})${distance != null ? ` · ${formatDistance(distance).toLowerCase()} de ${place?.name}` : ''}`],
    ['Se déplace jusqu’à', `${r.radius_km} km`],
    ['Publiée', formatFreshness(r.created_at)],
    [remaining.expired ? 'Terminée' : 'Recherche active', remaining.expired ? formatShortDate(r.expires_at) : remaining.label.replace(/^Jusqu’au/, 'jusqu’au')],
  ];

  return (
    <div className="container-page pb-28 pt-4 md:pb-16 md:pt-6">
      <BackLink fallback="/explorer" label="Demandes" />

      <div className="mt-4 grid gap-10 lg:grid-cols-12 lg:gap-14">
        <article className="lg:col-span-7">
          <p className="kicker">
            Recherché <span className="text-encre-3">· {categoryLabel(r.category)}</span>
          </p>
          <h1 className="mt-3 font-display text-[2.25rem] font-extrabold leading-[1.02] tracking-[-0.03em] md:text-[3.25rem]">{r.title}</h1>
          {r.reference ? (
            <p className="mt-3 text-lg text-encre-2">
              Référence <strong className="font-semibold text-encre">{r.reference}</strong>
              {r.reference_strict ? ' · ce modèle précisément' : ' · ou équivalent'}
            </p>
          ) : null}

          {photo ? (
            <figure className="mt-6 lg:hidden">
              <div className="relative overflow-hidden rounded-[2px] bg-creme">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo} alt={`Photo de référence pour : ${r.title}`} className="max-h-[22rem] w-full object-cover" />
                <span className="photo-tag">Photo de référence</span>
              </div>
              <figcaption className="mt-2 text-sm text-encre-3">Fournie par l’acheteur pour montrer le modèle recherché. Ce n’est pas un objet en vente.</figcaption>
            </figure>
          ) : null}

          {sp.publiee && isOwner ? (
            <p className="notice mt-6" role="status">
              <strong>Votre recherche est en ligne.</strong> Nous vous prévenons dès qu’une personne vous fait une offre.
            </p>
          ) : null}
          {statusNotice ? <p className={`${statusNotice.tone} mt-6`}>{statusNotice.text}</p> : null}

          <div className="mt-8 border-y-[1.5px] border-encre py-5">
            <p className="text-sm font-medium uppercase tracking-[0.08em] text-encre-3">Budget de l’acheteur</p>
            <p className="mt-1 font-display text-[2.75rem] font-extrabold leading-none tracking-[-0.03em] tabular md:text-[3.5rem]">
              {formatBudget(r.budget_cents)}
            </p>
            <p className="mt-2 text-sm text-encre-2">C’est le montant maximum qu’il est prêt à payer. Vous proposez votre propre prix.</p>
          </div>

          <dl className="mt-6 grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
            {facts.map(([k, v]) => (
              <div key={k}>
                <dt className="text-sm text-encre-3">{k}</dt>
                <dd className="font-medium">{v}</dd>
              </div>
            ))}
          </dl>

          <div className="mt-10">
            <CriteriaList r={r} />
          </div>

          {r.availability.length || r.availability_note ? (
            <section className="mt-10" aria-labelledby="dispos">
              <h2 id="dispos" className="kicker text-encre-3">
                Disponibilités pour la remise
              </h2>
              <p className="mt-3">{r.availability.map(availabilityLabel).join(' · ')}</p>
              {r.availability_note ? <p className="mt-1 text-encre-2">{r.availability_note}</p> : null}
            </section>
          ) : null}

          {r.description ? (
            <section className="mt-10" aria-labelledby="precisions">
              <h2 id="precisions" className="kicker text-encre-3">
                Précisions
              </h2>
              <p className="mt-3 whitespace-pre-line leading-relaxed">{r.description}</p>
            </section>
          ) : null}

          <div className="mt-10 rule pt-6">
            {buyer ? <BuyerCard p={buyer} /> : null}
            <p className="mt-4 flex items-start gap-2 text-sm text-encre-3">
              <Icon name="lock" className="mt-0.5 size-4 shrink-0" />
              La commune est approximative. L’adresse exacte se partage uniquement dans la messagerie privée, une fois l’échange engagé.
            </p>
            <div className="mt-2 flex flex-wrap gap-x-6">
              <ShareButton title={`Recherché : ${r.title}`} className="inline-flex min-h-11 items-center gap-2 text-sm text-encre-3 hover:text-encre" />
              {!isOwner ? <ReportButton targetType="request" targetId={r.id} signedIn={Boolean(viewer)} /> : null}
            </div>
          </div>
        </article>

        <aside className="lg:col-span-5">
          <div className="lg:sticky lg:top-24">
            {photo ? (
              <figure className="hidden lg:block">
                <div className="relative overflow-hidden rounded-[2px] bg-creme">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photo} alt={`Photo de référence pour : ${r.title}`} className="w-full object-cover" />
                  <span className="photo-tag">Photo de référence</span>
                </div>
                <figcaption className="mt-2 text-sm text-encre-3">Photo fournie par l’acheteur pour montrer le modèle recherché. Ce n’est pas un objet en vente.</figcaption>
              </figure>
            ) : null}

            <div className={`${photo ? 'mt-6' : ''} hidden rounded-[3px] bg-papier p-6 shadow-[var(--shadow-papier)] md:block`}>
              <OfferPanel open={open} isOwner={isOwner} offersCount={offersCount} myOffer={myOffer} offerHref={offerHref} requestId={r.id} budget={r.budget_cents} title={r.title} />
            </div>
          </div>
        </aside>
      </div>

      {/* Mobile : l'action principale reste sous le pouce, au-dessus de la navigation. */}
      <div className="fixed inset-x-0 bottom-[calc(4rem+var(--safe-bottom))] z-30 border-t border-trait bg-papier px-4 py-3 md:hidden">
        <OfferPanel compact open={open} isOwner={isOwner} offersCount={offersCount} myOffer={myOffer} offerHref={offerHref} requestId={r.id} budget={r.budget_cents} title={r.title} />
      </div>
    </div>
  );
}

function OfferPanel({
  compact = false,
  open,
  isOwner,
  offersCount,
  myOffer,
  offerHref,
  requestId,
  budget,
  title,
}: {
  compact?: boolean;
  open: boolean;
  isOwner: boolean;
  offersCount: number;
  myOffer: { id: string; status: string } | null;
  offerHref: string;
  requestId: string;
  budget: number;
  title: string;
}) {
  if (isOwner) {
    return (
      <div className={compact ? 'flex items-center justify-between gap-3' : ''}>
        <p className={compact ? 'text-sm' : 'font-semibold'}>
          C’est votre demande.{' '}
          <span className="text-encre-2">{offersCount ? `${offersCount} offre${offersCount > 1 ? 's' : ''} en cours.` : 'Aucune offre pour l’instant.'}</span>
        </p>
        <Link href={`/espace/demandes/${requestId}`} className={`btn btn-primary ${compact ? 'btn-sm shrink-0' : 'btn-block mt-4'}`}>
          {offersCount ? 'Comparer les offres' : 'Gérer ma demande'}
        </Link>
      </div>
    );
  }
  if (myOffer) {
    return (
      <div className={compact ? 'flex items-center justify-between gap-3' : ''}>
        <p className={compact ? 'text-sm font-medium' : 'font-semibold'}>Vous avez fait une offre pour cette demande.</p>
        <Link href="/espace/offres" className={`btn btn-secondary ${compact ? 'btn-sm shrink-0' : 'btn-block mt-4'}`}>
          Suivre mon offre
        </Link>
      </div>
    );
  }
  if (!open) {
    return (
      <div className={compact ? 'flex items-center justify-between gap-3' : ''}>
        <p className={compact ? 'text-sm' : 'font-semibold'}>Cette demande n’accepte plus d’offres.</p>
        <Link href={`/explorer?q=${encodeURIComponent(title)}`} className={`btn btn-secondary ${compact ? 'btn-sm shrink-0' : 'btn-block mt-4'}`}>
          Demandes similaires
        </Link>
      </div>
    );
  }
  if (compact) {
    return (
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-encre-3">Budget</p>
          <p className="truncate font-display text-xl font-extrabold leading-tight tabular">{formatBudget(budget)}</p>
        </div>
        <Link href={offerHref} className="btn btn-primary shrink-0 px-6">
          J’ai cet objet
        </Link>
      </div>
    );
  }
  return (
    <>
      <p className="font-display text-2xl font-bold leading-tight">Vous avez cet objet&nbsp;?</p>
      <p className="mt-2 text-encre-2">Indiquez son état réel, votre prix et, si vous le souhaitez, un créneau de retrait.</p>
      <Link href={offerHref} className="btn btn-primary btn-block mt-5 text-[1.0625rem]">
        J’ai cet objet
      </Link>
      <p className="mt-3 text-center text-sm text-encre-3">Gratuit · le règlement se fait lors de la remise en main propre</p>
    </>
  );
}
