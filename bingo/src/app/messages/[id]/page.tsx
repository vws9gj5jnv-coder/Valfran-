import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { blockUser, cancelAppointment, cancelDeal, confirmHandover, respondSlot, withdrawOffer } from '@/app/actions';
import { Icon } from '@/components/Icon';
import { ConversationLive } from '@/components/messages/ConversationLive';
import { MessageComposer } from '@/components/messages/MessageComposer';
import { ReviewForm } from '@/components/messages/ReviewForm';
import { SlotProposer } from '@/components/messages/SlotProposer';
import { AcceptOffer } from '@/components/offers/AcceptOffer';
import { ActionButton } from '@/components/ui/ActionButton';
import { BackLink } from '@/components/ui/BackLink';
import { ReportButton } from '@/components/ui/ReportButton';
import { offerStatus, StatusLine } from '@/components/ui/Status';
import { availabilityLabel, conditionLabel } from '@/lib/categories';
import { OFFER_COLUMNS, signedOfferPhotos, type Appointment, type OfferRow } from '@/lib/data/member';
import { formatDateTime, formatDay, formatEuros, formatSlot, formatTime } from '@/lib/format';
import { requestTime } from '@/lib/clock';
import { getServerSupabase, getViewer } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Conversation' };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> };

type Message = { id: string; sender_id: string | null; kind: string; body: string; appointment_id: string | null; created_at: string };

export default async function ConversationPage({ params, searchParams }: Props) {
  const { id } = await params;
  const sp = await searchParams;
  const viewer = await getViewer();
  if (!viewer) redirect(`/connexion?suite=/messages/${id}`);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await getServerSupabase();
  const { data: conv } = await supabase.from('conversations').select('id, offer_id, request_id, buyer_id, seller_id').eq('id', id).maybeSingle();
  if (!conv) notFound();

  const role: 'buyer' | 'seller' = conv.buyer_id === viewer.id ? 'buyer' : 'seller';
  const otherId = role === 'buyer' ? conv.seller_id : conv.buyer_id;
  const [{ data: offerRow }, { data: request }, { data: messageRows }, { data: apptRows }, { data: other }, { data: myReview }, { data: blocks }] = await Promise.all([
    supabase.from('offers').select(OFFER_COLUMNS).eq('id', conv.offer_id).maybeSingle(),
    supabase.from('requests').select('id, title, budget_cents, commune_name, availability, availability_note, status').eq('id', conv.request_id).maybeSingle(),
    supabase.from('messages').select('id, sender_id, kind, body, appointment_id, created_at').eq('conversation_id', id).order('created_at', { ascending: true }).limit(500),
    supabase.from('appointments').select('*').eq('offer_id', conv.offer_id).order('created_at', { ascending: true }),
    supabase.from('profiles').select('id, display_name, commune_name').eq('id', otherId).maybeSingle(),
    supabase.from('reviews').select('id').eq('offer_id', conv.offer_id).eq('author_id', viewer.id).maybeSingle(),
    supabase.from('blocks').select('blocked_id').eq('blocker_id', viewer.id).eq('blocked_id', otherId),
  ]);
  const offer = offerRow as OfferRow | null;
  if (!offer || !request) notFound();
  const messages = (messageRows ?? []) as Message[];
  const appts = (apptRows ?? []) as Appointment[];
  const photos = await signedOfferPhotos(offer.photo_paths ?? []);
  const otherName = other?.display_name ?? 'l’autre participant';
  const iBlocked = Boolean(blocks?.length);

  const confirmed = appts.find((a) => a.status === 'confirmed') ?? null;
  const proposed = [...appts].reverse().find((a) => a.status === 'proposed') ?? null;
  const st = offerStatus(offer.status, role, offer.status_reason);
  const myConfirm = role === 'buyer' ? offer.buyer_confirmed_at : offer.seller_confirmed_at;
  const theirConfirm = role === 'buyer' ? offer.seller_confirmed_at : offer.buyer_confirmed_at;
  const apptById = new Map(appts.map((a) => [a.id, a]));
  const firstPhoto = offer.photo_paths?.[0] ? photos[offer.photo_paths[0]] : null;

  const showDayAt = new Set(messages.filter((m, i) => i === 0 || formatDay(m.created_at) !== formatDay(messages[i - 1].created_at)).map((m) => m.id));

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-4rem)] max-w-3xl flex-col px-4 md:px-8">
      <ConversationLive conversationId={id} lastMessageId={messages.at(-1)?.id ?? null} />
      <div className="pt-3">
        <BackLink fallback="/messages" label="Messages" />
      </div>

      {sp.offre === 'envoyee' ? (
        <p className="notice mt-2" role="status">
          Offre envoyée. {otherName} est prévenu et peut vous répondre ici.
        </p>
      ) : null}

      {/* Rappel de l'objet et du prix */}
      <section className="mt-3 rounded-[3px] bg-papier p-4 shadow-[var(--shadow-papier)]" aria-label="Offre concernée">
        <div className="flex gap-4">
          {firstPhoto ? (
            <a href={firstPhoto} target="_blank" rel="noreferrer" className="shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={firstPhoto} alt={`Photo de ${offer.title}`} className="size-20 rounded-[2px] object-cover" />
            </a>
          ) : null}
          <div className="min-w-0 flex-1">
            <p className="text-sm text-encre-3">
              {role === 'buyer' ? 'Offre de' : 'Votre offre à'}{' '}
              <Link href={`/membres/${otherId}`} className="font-semibold text-encre hover:underline">
                {otherName}
              </Link>{' '}
              pour{' '}
              <Link href={`/demandes/${request.id}`} className="underline decoration-1 underline-offset-2">
                {request.title}
              </Link>
            </p>
            <p className="mt-1 flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="font-display text-lg font-bold leading-tight">{offer.title}</span>
              <span className="font-display text-2xl font-extrabold tabular">{formatEuros(offer.price_cents)}</span>
            </p>
            <p className="text-sm text-encre-2">
              {conditionLabel(offer.condition)}
              {offer.reference ? ` · réf. ${offer.reference}` : ''} · budget de l’acheteur {formatEuros(request.budget_cents)}
            </p>
            <div className="mt-2">
              <StatusLine {...st} />
            </div>
          </div>
        </div>

        {/* Action suivante */}
        <div className="mt-4 border-t border-trait pt-4">
          {offer.status === 'pending' && role === 'buyer' && request.status === 'open' ? (
            <AcceptOffer offerId={offer.id} slots={offer.proposed_slots ?? []} sellerName={otherName} now={requestTime()} />
          ) : null}

          {(offer.status === 'pending' || offer.status === 'on_hold') && role === 'seller' ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-encre-2">
                {offer.proposed_slots?.length ? `Créneaux proposés : ${offer.proposed_slots.map((s) => formatSlot(s.start, s.end)).join(' ; ')}.` : 'Vous pourrez convenir d’un créneau une fois l’offre acceptée.'}
              </p>
              <ActionButton action={withdrawOffer.bind(null, offer.id)} className="btn btn-quiet" confirmLabel="Retirer l’offre" confirmText="L’acheteur sera prévenu.">
                Retirer mon offre
              </ActionButton>
            </div>
          ) : null}

          {offer.status === 'accepted' ? (
            <div className="space-y-4">
              {confirmed ? (
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold">
                      <Icon name="calendar" className="mr-1.5 inline size-5 align-[-4px]" />
                      Rendez-vous : {formatDateTime(confirmed.starts_at)} – {formatTime(confirmed.ends_at)}
                    </p>
                    {confirmed.place ? <p className="text-sm text-encre-2">Lieu : {confirmed.place}</p> : null}
                  </div>
                  <ActionButton action={cancelAppointment.bind(null, confirmed.id)} className="btn btn-quiet text-sm" confirmLabel="Annuler le rendez-vous">
                    Annuler le rendez-vous
                  </ActionButton>
                </div>
              ) : proposed ? (
                proposed.proposed_by === viewer.id ? (
                  <p className="text-sm text-encre-2">
                    Vous avez proposé {formatSlot(proposed.starts_at, proposed.ends_at)}. En attente de la réponse de {otherName}.
                  </p>
                ) : (
                  <div>
                    <p className="font-semibold">
                      {otherName} propose : {formatSlot(proposed.starts_at, proposed.ends_at)}
                      {proposed.place ? ` · ${proposed.place}` : ''}
                    </p>
                    <div className="mt-3 flex flex-wrap items-start gap-2">
                      <ActionButton action={respondSlot.bind(null, proposed.id, true)} className="btn btn-primary btn-sm">
                        Confirmer ce créneau
                      </ActionButton>
                      <ActionButton action={respondSlot.bind(null, proposed.id, false)} className="btn btn-secondary btn-sm">
                        Refuser
                      </ActionButton>
                    </div>
                  </div>
                )
              ) : (
                <SlotProposer
                  offerId={offer.id}
                  hint={
                    request.availability?.length || request.availability_note
                      ? `Disponibilités de l’acheteur : ${[...(request.availability ?? []).map(availabilityLabel), request.availability_note].filter(Boolean).join(' · ')}`
                      : undefined
                  }
                />
              )}

              <div className="flex flex-wrap items-start justify-between gap-3 border-t border-trait pt-4">
                <div>
                  <p className="font-semibold">Remise en main propre</p>
                  <p className="text-sm text-encre-2">
                    {myConfirm
                      ? `Vous avez confirmé. En attente de ${otherName}.`
                      : theirConfirm
                        ? `${otherName} a confirmé la remise. Confirmez de votre côté.`
                        : 'Une fois l’objet remis et réglé, confirmez la remise.'}{' '}
                    Le règlement se fait entre vous, lors de la remise.
                  </p>
                </div>
                {!myConfirm ? (
                  <ActionButton action={confirmHandover.bind(null, offer.id)} className="btn btn-primary btn-sm" confirmLabel="Oui, l’objet est remis" confirmText="L’objet a bien été remis ?">
                    Confirmer la remise
                  </ActionButton>
                ) : null}
              </div>
              <ActionButton action={cancelDeal.bind(null, offer.id, null)} className="text-sm text-encre-3 underline underline-offset-2" confirmLabel="Annuler la remise" confirmText="La demande et l’objet redeviendront disponibles.">
                Annuler la remise
              </ActionButton>
            </div>
          ) : null}

          {offer.status === 'completed' ? (
            myReview ? (
              <p className="text-sm text-encre-2">Remise terminée. Merci pour votre avis.</p>
            ) : (
              <ReviewForm offerId={offer.id} otherName={otherName} />
            )
          ) : null}

          {['declined', 'withdrawn', 'cancelled'].includes(offer.status) ? <p className="text-sm text-encre-2">Cet échange est terminé.</p> : null}
        </div>
      </section>

      {/* Fil des messages */}
      <ol className="mt-6 flex-1 space-y-3" aria-label="Messages" aria-live="polite">
        {messages.map((m) => {
          const day = formatDay(m.created_at);
          const showDay = showDayAt.has(m.id);
          const mine = m.sender_id === viewer.id;
          const appt = m.appointment_id ? apptById.get(m.appointment_id) : null;
          return (
            <li key={m.id}>
              {showDay ? <p className="my-4 text-center text-xs font-medium uppercase tracking-[0.08em] text-encre-3">{day}</p> : null}
              {m.kind === 'system' || (m.kind === 'slot' && !m.sender_id) ? (
                <p className="mx-auto max-w-md text-center text-sm text-encre-2">
                  {m.kind === 'slot' ? <Icon name="calendar" className="mr-1 inline size-4 align-[-3px]" /> : null}
                  {m.body}
                </p>
              ) : (
                <div className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[85%] rounded-[14px] px-4 py-2.5 ${mine ? 'rounded-br-[4px] bg-sapin text-papier' : 'rounded-bl-[4px] bg-papier text-encre shadow-[inset_0_0_0_1px_var(--color-trait)]'}`}>
                    {m.kind === 'address' ? (
                      <p className={`mb-1 flex items-center gap-1.5 text-xs font-semibold ${mine ? 'text-papier/80' : 'text-encre-3'}`}>
                        <Icon name="lock" className="size-3.5" />
                        Adresse partagée en privé
                      </p>
                    ) : null}
                    {m.kind === 'slot' && appt ? (
                      <p className={`mb-1 text-xs font-semibold ${mine ? 'text-papier/80' : 'text-encre-3'}`}>Proposition de créneau</p>
                    ) : null}
                    <p className="whitespace-pre-line break-words">{m.body}</p>
                    <p className={`mt-1 text-right text-[0.6875rem] ${mine ? 'text-papier/70' : 'text-encre-3'}`}>{formatTime(m.created_at)}</p>
                  </div>
                </div>
              )}
              {!mine && m.sender_id && m.kind !== 'system' ? (
                <div className="mt-0.5">
                  <ReportButton targetType="message" targetId={m.id} signedIn label="Signaler" className="inline-flex min-h-8 items-center gap-1 text-xs text-encre-3 hover:text-encre" />
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>
      <div id="fin-conversation" />

      <div className="bottom-safe sticky bottom-0 z-20 -mx-4 mt-4 border-t border-trait bg-ivoire px-4 md:-mx-8 md:px-8">
        <MessageComposer
          conversationId={id}
          otherName={otherName}
          disabled={iBlocked ? 'Vous avez bloqué ce membre. Débloquez-le depuis votre profil pour lui écrire.' : null}
        />
      </div>

      <div className="flex flex-wrap gap-x-6 pb-6 pt-2 text-sm">
        <ReportButton targetType="offer" targetId={offer.id} signedIn label="Signaler cet échange" />
        {!iBlocked ? (
          <ActionButton action={blockUser.bind(null, otherId)} className="inline-flex min-h-11 items-center gap-2 text-sm text-encre-3 hover:text-encre" confirmLabel="Bloquer" confirmText={`Bloquer ${otherName} ?`}>
            <Icon name="ban" className="size-4" />
            Bloquer {otherName}
          </ActionButton>
        ) : null}
      </div>
    </div>
  );
}
