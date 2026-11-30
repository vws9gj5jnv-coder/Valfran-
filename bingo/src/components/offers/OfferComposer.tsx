'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { Icon } from '@/components/Icon';
import { CommuneInput } from '@/components/location/CommuneInput';
import { PhotoPicker, type PickedPhoto } from '@/components/photos/PhotoPicker';
import { OBJECT_DRAFT_KEY, type ObjectDraft } from '@/components/seller/SellerFlow';
import {
  availabilityLabel,
  CONDITIONS,
  criterionDef,
  criterionValueLabel,
  type ConditionId,
  type CriterionDef,
  type RequestCriterion,
} from '@/lib/categories';
import { clearDraft, loadDraft, saveDraft } from '@/lib/drafts';
import { errorCode, frenchError, isNetworkError, OFFLINE_MESSAGE } from '@/lib/errors';
import { formatBudget, formatEuros, parseEurosToCents } from '@/lib/format';
import { placeLabel, type Place } from '@/lib/location';
import { detectReference, inferAttributes, normalizeRef, refRelation } from '@/lib/refs';
import { getBrowserSupabase } from '@/lib/supabase/client';
import { newId } from '@/lib/uuid';

export type ComposerRequest = {
  id: string;
  title: string;
  category: string;
  reference: string | null;
  reference_strict: boolean;
  brand: string | null;
  brand_strict: boolean;
  budget_cents: number;
  commune_name: string;
  department: string;
  accepted_conditions: string[];
  criteria: RequestCriterion[];
  availability: string[];
  availability_note: string | null;
  buyer_name: string;
};

export type ComposerItem = {
  id: string;
  title: string;
  brand: string | null;
  reference: string | null;
  attributes: Record<string, unknown>;
  condition: string | null;
  min_price_cents: number | null;
  photos: { path: string; url: string }[];
};

type Slot = { date: string; start: string; end: string };

type OfferDraft = {
  clientToken: string;
  title: string;
  reference: string;
  brand: string;
  condition: ConditionId | '';
  price: string;
  answers: Record<string, string>;
  photos: PickedPhoto[];
  closetPhotoPaths: string[];
  slots: Slot[];
  message: string;
  place: Place | null;
};

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function attrToAnswer(v: unknown): string {
  if (v === true) return 'true';
  if (v === false) return 'false';
  return v == null ? '' : String(v);
}

/** Même logique que private.compare_criterion, pour prévenir avant l'envoi. */
function compare(def: CriterionDef | undefined, c: RequestCriterion, answer: string): 'ok' | 'mismatch' | 'unknown' {
  if (!answer) return 'unknown';
  if (!def) return 'unknown';
  if (def.kind === 'tri') return answer === c.value ? 'ok' : 'mismatch';
  if (def.kind === 'number') {
    const a = Number(String(c.value).replace(',', '.'));
    const b = Number(answer.replace(',', '.'));
    if (!Number.isFinite(a) || !Number.isFinite(b)) return 'unknown';
    const tol = c.tolerance ?? def.tolerance ?? 0;
    return Math.abs(a - b) <= tol ? 'ok' : 'mismatch';
  }
  if (def.kind === 'boolean') return (answer === 'true') === (c.value === true || c.value === 'true') ? 'ok' : 'mismatch';
  return normalizeRef(String(c.value)) === normalizeRef(answer) ? 'ok' : 'mismatch';
}

function answerValue(def: CriterionDef | undefined, answer: string): string | number | boolean {
  if (def?.kind === 'number') return Number(answer.replace(',', '.'));
  if (def?.kind === 'boolean') return answer === 'true';
  if (def?.key === 'focal') return answer.replace(/\s*mm\s*$/i, '').trim();
  return answer.trim();
}

export function OfferComposer({
  request,
  viewerId,
  sellerPlace,
  closetItem,
  fromObject,
}: {
  request: ComposerRequest;
  viewerId: string | null;
  sellerPlace: Place | null;
  closetItem: ComposerItem | null;
  fromObject: boolean;
}) {
  const router = useRouter();
  const draftKey = `offre:${request.id}`;
  const [d, setD] = useState<OfferDraft | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<{ text: string; offline: boolean } | null>(null);

  const asked = useMemo(() => (request.criteria ?? []).filter((c) => c.value !== 'indifferent'), [request.criteria]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const saved = await loadDraft<OfferDraft>(draftKey);
      if (!alive) return;
      if (saved?.clientToken) {
        setD(saved);
        return;
      }
      const obj = fromObject ? await loadDraft<ObjectDraft>(OBJECT_DRAFT_KEY) : null;
      const base: OfferDraft = {
        clientToken: newId(),
        title: closetItem?.title ?? obj?.title ?? request.title,
        reference: closetItem
          ? (closetItem.reference ?? '')
          : obj
            ? obj.reference || detectReference(obj.title) || ''
            : (request.reference ?? ''),
        brand: closetItem?.brand ?? obj?.brand ?? request.brand ?? '',
        condition: (closetItem?.condition as ConditionId) ?? '',
        price: '',
        answers: {},
        photos: obj?.photo ? [obj.photo] : [],
        closetPhotoPaths: closetItem?.photos.map((p) => p.path) ?? [],
        slots: [],
        message: '',
        place: sellerPlace ?? obj?.place ?? null,
      };
      const inferred = inferAttributes(`${base.title} ${base.reference}`);
      for (const c of request.criteria ?? []) {
        const fromItem = closetItem?.attributes?.[c.key];
        const v = fromItem ?? inferred[c.key];
        if (v != null) base.answers[c.key] = attrToAnswer(v);
      }
      if (closetItem?.min_price_cents && closetItem.min_price_cents <= request.budget_cents) {
        base.price = String(Math.round(request.budget_cents / 100));
      }
      setD(base);
    })();
    return () => {
      alive = false;
    };
    // Chargement unique par demande : les propriétés serveur changent d'identité à chaque rendu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey]);

  useEffect(() => {
    if (!d) return;
    const t = setTimeout(() => saveDraft(draftKey, d), 300);
    return () => clearTimeout(t);
  }, [d, draftKey]);

  if (!d) return <p className="py-10 text-encre-3">Chargement…</p>;

  const update = (patch: Partial<OfferDraft>) => setD((x) => (x ? { ...x, ...patch } : x));
  const cents = parseEurosToCents(d.price);
  const refRel = request.reference ? refRelation(normalizeRef(request.reference), normalizeRef(d.reference)) : null;
  const refBlocking = Boolean(request.reference && request.reference_strict && d.reference && refRel === 'different');
  const blocking = asked.filter((c) => c.required && compare(criterionDef(request.category, c.key), c, d.answers[c.key] ?? '') === 'mismatch');

  function validate(): Record<string, string> {
    const e: Record<string, string> = {};
    if (!d) return e;
    if (d.title.trim().length < 2) e.title = 'Indiquez le nom de votre objet.';
    if (!d.condition) e.condition = 'Indiquez l’état réel de votre objet.';
    if (cents == null || cents < 100) e.price = 'Indiquez votre prix en euros, par exemple 110.';
    if (!d.place) e.place = 'Indiquez votre commune pour calculer la distance.';
    d.slots.forEach((s, i) => {
      if (!s.date || !s.start || !s.end) e[`slot${i}`] = 'Complétez ce créneau ou retirez-le.';
      else if (s.end <= s.start) e[`slot${i}`] = 'L’heure de fin doit suivre l’heure de début.';
      else if (new Date(`${s.date}T${s.start}`) < new Date()) e[`slot${i}`] = 'Choisissez un créneau à venir.';
    });
    return e;
  }

  async function send() {
    if (!d) return;
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) {
      const first = Object.keys(e)[0];
      document.getElementById(`champ-${first}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    await saveDraft(draftKey, d);
    if (!viewerId) {
      router.push(`/connexion?suite=${encodeURIComponent(`/demandes/${request.id}/offre`)}`);
      return;
    }
    setBusy(true);
    setSubmitError(null);
    const supabase = getBrowserSupabase();
    try {
      let current = d;
      const paths: string[] = [];
      setStage('Envoi des photos…');
      for (const p of current.photos) {
        if (p.uploadedPath) {
          paths.push(p.uploadedPath);
          continue;
        }
        const path = `${viewerId}/${current.clientToken}-${p.id.slice(0, 8)}.jpg`;
        const { error } = await supabase.storage.from('offer-photos').upload(path, p.blob, { contentType: 'image/jpeg' });
        if (error && !/exist|duplicate/i.test(error.message)) throw error;
        paths.push(path);
        current = { ...current, photos: current.photos.map((x) => (x.id === p.id ? { ...x, uploadedPath: path } : x)) };
        setD(current);
        await saveDraft(draftKey, current);
      }
      for (const [i, src] of current.closetPhotoPaths.entries()) {
        const target = `${viewerId}/${current.clientToken}-placard-${i}.jpg`;
        const { data: blob, error: dlError } = await supabase.storage.from('item-photos').download(src);
        if (dlError || !blob) throw dlError ?? new Error('photo');
        const { error } = await supabase.storage.from('offer-photos').upload(target, blob, { contentType: 'image/jpeg' });
        if (error && !/exist|duplicate/i.test(error.message)) throw error;
        paths.push(target);
      }
      setStage('Envoi de l’offre…');
      const answers: Record<string, unknown> = {};
      for (const c of request.criteria ?? []) {
        const a = current.answers[c.key];
        if (a) answers[c.key] = answerValue(criterionDef(request.category, c.key), a);
      }
      const { data: offerId, error } = await supabase.rpc('create_offer', {
        p_request_id: request.id,
        p_client_token: current.clientToken,
        p_item_id: closetItem?.id ?? null,
        p_item: {
          title: current.title.trim(),
          brand: current.brand.trim() || null,
          reference: current.reference.trim() || null,
          category: request.category,
          attributes: inferAttributes(`${current.title} ${current.reference}`),
          commune_insee: current.place?.insee ?? null,
        },
        p_offer: {
          condition: current.condition,
          price_cents: cents,
          message: current.message.trim() || null,
          answers,
          photo_paths: paths.slice(0, 6),
          proposed_slots: current.slots.map((s) => ({
            start: new Date(`${s.date}T${s.start}`).toISOString(),
            end: new Date(`${s.date}T${s.end}`).toISOString(),
          })),
        },
      });
      if (error) throw error;
      const { data: conv } = await supabase.from('conversations').select('id').eq('offer_id', offerId as string).maybeSingle();
      await clearDraft(draftKey);
      if (fromObject) await clearDraft(OBJECT_DRAFT_KEY);
      router.push(conv ? `/messages/${conv.id}?offre=envoyee` : '/espace/offres');
      router.refresh();
    } catch (err) {
      const code = errorCode(err);
      if (code === 'ALREADY_OFFERED') {
        await clearDraft(draftKey);
      }
      setSubmitError({ text: isNetworkError(err) ? OFFLINE_MESSAGE : frenchError(err), offline: isNetworkError(err) });
      setBusy(false);
      setStage(null);
    }
  }

  return (
    <div className="mx-auto max-w-2xl">
      <p className="kicker text-encre-3">Votre offre</p>
      <h1 className="mt-2 font-display text-[2.1rem] font-extrabold leading-[1.02] tracking-[-0.03em] md:text-[2.6rem]">Proposer votre objet</h1>

      <div className="annonce mt-6 p-5">
        <p className="kicker">
          Recherché <span className="text-encre-3">par {request.buyer_name}</span>
        </p>
        <p className="mt-1 font-display text-xl font-bold leading-tight">{request.title}</p>
        <p className="mt-2 text-sm text-encre-2">
          Budget <strong className="text-encre">{formatBudget(request.budget_cents)}</strong> · {request.commune_name} ({request.department})
        </p>
        {request.availability.length || request.availability_note ? (
          <p className="mt-1 text-sm text-encre-2">
            Disponible : {[...request.availability.map(availabilityLabel), request.availability_note].filter(Boolean).join(' · ')}
          </p>
        ) : null}
      </div>

      <div className="mt-8 space-y-9">
        <section aria-labelledby="objet">
          <h2 id="objet" className="font-display text-xl font-bold">
            Votre objet
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-[1.4fr_1fr]">
            <div id="champ-title">
              <label htmlFor="o-titre" className="field-label">
                Nom
              </label>
              <input id="o-titre" className="input" value={d.title} maxLength={90} onChange={(e) => update({ title: e.target.value })} aria-invalid={errors.title ? true : undefined} />
              {errors.title ? <p className="field-error">{errors.title}</p> : null}
            </div>
            <div>
              <label htmlFor="o-ref" className="field-label">
                Référence
              </label>
              <input id="o-ref" className="input" value={d.reference} maxLength={60} placeholder={request.reference ?? 'Si vous la connaissez'} onChange={(e) => update({ reference: e.target.value })} />
            </div>
          </div>
          {request.reference ? (
            <p className={`mt-2 text-sm ${refBlocking ? 'font-medium text-brique' : refRel === 'variant' ? 'text-ocre' : refRel === 'exact' ? 'font-medium text-sapin' : 'text-encre-3'}`}>
              {refRel === 'exact'
                ? 'Référence exacte.'
                : refRel === 'variant'
                  ? `Variante de la référence demandée (${request.reference}) : précisez la différence dans votre message.`
                  : refBlocking
                    ? `L’acheteur cherche précisément la référence ${request.reference} : votre offre ne pourra pas être envoyée avec une autre référence.`
                    : request.reference_strict
                      ? `L’acheteur cherche précisément la référence ${request.reference}.`
                      : `Référence souhaitée : ${request.reference} ou équivalent.`}
            </p>
          ) : null}
        </section>

        {asked.length ? (
          <section aria-labelledby="questions">
            <h2 id="questions" className="font-display text-xl font-bold">
              Ce que l’acheteur demande
            </h2>
            <div className="mt-4 space-y-5">
              {asked.map((c) => {
                const def = criterionDef(request.category, c.key);
                const answer = d.answers[c.key] ?? '';
                const status = compare(def, c, answer);
                return (
                  <div key={c.key} className="rounded-md bg-papier p-4">
                    <p className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-semibold">{def?.question ?? criterionValueLabel(request.category, c)}</span>
                      <span className={`text-sm ${c.required ? 'font-semibold text-encre' : 'text-encre-3'}`}>
                        {c.required ? 'Exigé' : 'Souhaité'} : {criterionValueLabel(request.category, c)}
                      </span>
                    </p>
                    <div className="mt-3">
                      <AnswerInput def={def} value={answer} onChange={(v) => update({ answers: { ...d.answers, [c.key]: v } })} />
                    </div>
                    {status === 'mismatch' ? (
                      <p className={`mt-2 text-sm ${c.required ? 'font-medium text-brique' : 'text-ocre'}`}>
                        {c.required ? 'Ne correspond pas à une exigence : l’offre ne pourra pas être envoyée.' : 'Différent de la préférence de l’acheteur : vous pouvez tout de même proposer.'}
                      </p>
                    ) : status === 'unknown' ? (
                      <p className="mt-2 text-sm text-ocre">À vérifier : répondez pour rassurer l’acheteur.</p>
                    ) : (
                      <p className="mt-2 text-sm font-medium text-sapin">Conforme.</p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

        <fieldset id="champ-condition">
          <legend className="font-display text-xl font-bold">État réel</legend>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {CONDITIONS.map((c) => {
              const accepted = request.accepted_conditions.includes(c.id);
              const checked = d.condition === c.id;
              return (
                <label
                  key={c.id}
                  className={`flex min-h-14 cursor-pointer items-start gap-3 rounded-md border-[1.5px] p-3 ${checked ? 'border-encre bg-papier' : 'border-trait-fort'} ${accepted ? '' : 'cursor-not-allowed opacity-55'}`}
                >
                  <input type="radio" name="etat" className="mt-1 size-5 accent-[var(--color-sapin)]" checked={checked} disabled={!accepted} onChange={() => update({ condition: c.id })} />
                  <span>
                    <span className="block font-semibold">{c.label}</span>
                    <span className="block text-sm text-encre-3">{accepted ? c.hint : 'Non accepté par l’acheteur'}</span>
                  </span>
                </label>
              );
            })}
          </div>
          {errors.condition ? <p className="field-error">{errors.condition}</p> : null}
        </fieldset>

        <div id="champ-price">
          <label htmlFor="o-prix" className="font-display text-xl font-bold">
            Votre prix
          </label>
          <div className="relative mt-3 max-w-[14rem]">
            <input
              id="o-prix"
              className="input pr-10 text-lg font-semibold tabular"
              inputMode="decimal"
              placeholder={String(Math.round(request.budget_cents / 100))}
              value={d.price}
              aria-invalid={errors.price ? true : undefined}
              onChange={(e) => update({ price: e.target.value.replace(/[^\d,.\s]/g, '').slice(0, 9) })}
            />
            <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-encre-3">€</span>
          </div>
          {errors.price ? (
            <p className="field-error">{errors.price}</p>
          ) : (
            <p className="field-help">
              Budget de l’acheteur : {formatBudget(request.budget_cents)}.
              {cents && cents > request.budget_cents ? ' Votre prix est au-dessus : il pourra tout de même accepter.' : ''}
            </p>
          )}
          {closetItem?.min_price_cents && cents != null && cents < closetItem.min_price_cents ? (
            <p className="mt-1 text-sm font-medium text-ocre">En dessous de votre prix minimum ({formatEuros(closetItem.min_price_cents)}), visible par vous seul.</p>
          ) : null}
        </div>

        <section aria-labelledby="photos">
          <h2 id="photos" className="font-display text-xl font-bold">
            Photos utiles
          </h2>
          <p className="mt-1 text-sm text-encre-2">Montrez l’objet réel : vue d’ensemble, référence, traces d’usure. Seul l’acheteur les verra.</p>
          {closetItem?.photos.length ? (
            <ul className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4">
              {closetItem.photos.map((p) => {
                const on = d.closetPhotoPaths.includes(p.path);
                return (
                  <li key={p.path}>
                    <label className={`relative block aspect-square cursor-pointer overflow-hidden rounded-md ${on ? 'ring-2 ring-sapin' : 'opacity-60'}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p.url} alt="Photo de votre placard" className="size-full object-cover" />
                      <input
                        type="checkbox"
                        className="absolute left-2 top-2 size-5 accent-[var(--color-sapin)]"
                        checked={on}
                        onChange={() => update({ closetPhotoPaths: on ? d.closetPhotoPaths.filter((x) => x !== p.path) : [...d.closetPhotoPaths, p.path] })}
                        aria-label="Joindre cette photo à l’offre"
                      />
                    </label>
                  </li>
                );
              })}
            </ul>
          ) : null}
          <div className="mt-4">
            <PhotoPicker photos={d.photos} onChange={(photos) => update({ photos })} max={Math.max(0, 6 - d.closetPhotoPaths.length)} />
          </div>
        </section>

        <section aria-labelledby="creneaux">
          <h2 id="creneaux" className="font-display text-xl font-bold">
            Créneau de retrait <span className="text-base font-normal text-encre-3">(facultatif)</span>
          </h2>
          <p className="mt-1 text-sm text-encre-2">L’acheteur pourra en choisir un en acceptant votre offre. Sinon, vous en conviendrez dans la messagerie.</p>
          <div className="mt-4 space-y-3">
            {d.slots.map((s, i) => (
              <div key={i} id={`champ-slot${i}`} className="rounded-md bg-papier p-3">
                <div className="grid grid-cols-[1fr_auto] items-end gap-3 sm:grid-cols-[1.4fr_1fr_1fr_auto]">
                  <div className="col-span-2 sm:col-span-1">
                    <label className="field-label text-sm" htmlFor={`slot-date-${i}`}>
                      Jour
                    </label>
                    <input id={`slot-date-${i}`} type="date" min={todayIso()} className="input" value={s.date} onChange={(e) => update({ slots: d.slots.map((x, j) => (j === i ? { ...x, date: e.target.value } : x)) })} />
                  </div>
                  <div>
                    <label className="field-label text-sm" htmlFor={`slot-start-${i}`}>
                      De
                    </label>
                    <input id={`slot-start-${i}`} type="time" step={900} className="input" value={s.start} onChange={(e) => update({ slots: d.slots.map((x, j) => (j === i ? { ...x, start: e.target.value } : x)) })} />
                  </div>
                  <div>
                    <label className="field-label text-sm" htmlFor={`slot-end-${i}`}>
                      À
                    </label>
                    <input id={`slot-end-${i}`} type="time" step={900} className="input" value={s.end} onChange={(e) => update({ slots: d.slots.map((x, j) => (j === i ? { ...x, end: e.target.value } : x)) })} />
                  </div>
                  <button type="button" className="inline-flex size-12 items-center justify-center rounded-full hover:bg-creme" aria-label="Retirer ce créneau" onClick={() => update({ slots: d.slots.filter((_, j) => j !== i) })}>
                    <Icon name="trash" className="size-5" />
                  </button>
                </div>
                {errors[`slot${i}`] ? <p className="field-error">{errors[`slot${i}`]}</p> : null}
              </div>
            ))}
            {d.slots.length < 3 ? (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => update({ slots: [...d.slots, { date: '', start: '10:00', end: '11:00' }] })}>
                <Icon name="plus" className="size-4" />
                Ajouter un créneau
              </button>
            ) : null}
          </div>
        </section>

        <div id="champ-place">
          {d.place ? (
            <p className="text-sm text-encre-2">
              Retrait autour de <strong className="text-encre">{placeLabel(d.place)}</strong>.{' '}
              <button type="button" className="link" onClick={() => update({ place: null })}>
                Modifier
              </button>
            </p>
          ) : (
            <CommuneInput value={null} onChange={(p) => update({ place: p })} label="Votre commune" error={errors.place} />
          )}
        </div>

        <div>
          <label htmlFor="o-message" className="font-display text-xl font-bold">
            Un mot pour {request.buyer_name} <span className="text-base font-normal text-encre-3">(facultatif)</span>
          </label>
          <textarea id="o-message" className="input mt-3" maxLength={1000} placeholder="Historique, accessoires fournis, raison de la vente…" value={d.message} onChange={(e) => update({ message: e.target.value })} />
          <p className="field-help">Ne partagez pas votre adresse ici : vous pourrez la transmettre en privé une fois l’offre acceptée.</p>
        </div>
      </div>

      {submitError ? (
        <div className={`notice ${submitError.offline ? 'notice-warn' : 'notice-error'} mt-8`} role="alert">
          <p>{submitError.text}</p>
          {submitError.offline ? (
            <button type="button" className="btn btn-secondary btn-sm mt-3" onClick={send}>
              <Icon name="refresh" className="size-4" />
              Réessayer
            </button>
          ) : null}
        </div>
      ) : null}

      {blocking.length || refBlocking ? (
        <p className="notice notice-error mt-8">Votre objet ne remplit pas une exigence de l’acheteur. Corrigez votre réponse si elle est erronée.</p>
      ) : null}

      <div className="sticky bottom-[calc(4rem+var(--safe-bottom))] z-20 -mx-4 mt-8 border-t border-trait bg-ivoire px-4 py-3 md:static md:mx-0 md:border-0 md:bg-transparent md:px-0">
        <button type="button" className="btn btn-primary btn-block text-[1.0625rem] md:w-auto md:px-10" onClick={send} disabled={busy || blocking.length > 0 || refBlocking}>
          {busy ? (stage ?? 'Envoi…') : viewerId ? 'Envoyer mon offre' : 'Envoyer mon offre'}
        </button>
        {!viewerId ? (
          <p className="mt-2 text-center text-sm text-encre-3 md:text-left">
            Connexion demandée à l’envoi : votre offre est conservée.{' '}
            <Link href={`/inscription?suite=${encodeURIComponent(`/demandes/${request.id}/offre`)}`} className="link">
              Créer un compte
            </Link>
          </p>
        ) : null}
      </div>
    </div>
  );
}

function AnswerInput({ def, value, onChange }: { def: CriterionDef | undefined; value: string; onChange: (v: string) => void }) {
  if (!def) return <input className="input" value={value} onChange={(e) => onChange(e.target.value)} />;
  if (def.kind === 'tri') {
    return (
      <div className="flex flex-wrap gap-2">
        {['avec', 'sans'].map((v) => (
          <label key={v} className="choice">
            <input type="radio" name={`rep-${def.key}`} checked={value === v} onChange={() => onChange(v)} />
            {v === 'avec' ? `Avec ${def.label.toLowerCase()}` : `Sans ${def.label.toLowerCase()}`}
          </label>
        ))}
      </div>
    );
  }
  if (def.kind === 'boolean') {
    return (
      <div className="flex flex-wrap gap-2">
        {[
          ['true', 'Oui'],
          ['false', 'Non'],
        ].map(([v, l]) => (
          <label key={v} className="choice">
            <input type="radio" name={`rep-${def.key}`} checked={value === v} onChange={() => onChange(v)} />
            {l}
          </label>
        ))}
      </div>
    );
  }
  if (def.kind === 'select') {
    return (
      <select className="input" value={value} onChange={(e) => onChange(e.target.value)} aria-label={def.label}>
        <option value="">Choisir</option>
        {def.options!.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    );
  }
  return (
    <div className="relative max-w-[16rem]">
      <input
        className={`input ${def.unit ? 'pr-12' : ''} ${def.kind === 'number' ? 'tabular' : ''}`}
        inputMode={def.kind === 'number' ? 'decimal' : undefined}
        placeholder={def.placeholder}
        value={value}
        aria-label={def.label}
        onChange={(e) => onChange(def.kind === 'number' ? e.target.value.replace(/[^\d,.]/g, '') : e.target.value)}
      />
      {def.unit ? <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-encre-3">{def.unit}</span> : null}
    </div>
  );
}
