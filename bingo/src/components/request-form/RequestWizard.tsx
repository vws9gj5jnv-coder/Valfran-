'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import { CommuneInput } from '@/components/location/CommuneInput';
import { LocateButton } from '@/components/location/LocateButton';
import { PhotoPicker, type PickedPhoto } from '@/components/photos/PhotoPicker';
import {
  AVAILABILITY,
  CATEGORIES,
  CATEGORY_BY_ID,
  CONDITIONS,
  CRITERIA,
  DEFAULT_CONDITIONS,
  RADIUS_OPTIONS,
  categoryLabel,
  conditionLabel,
  criterionValueLabel,
  detectCategory,
  type CategoryId,
  type ConditionId,
  type CriterionDef,
  type RequestCriterion,
} from '@/lib/categories';
import { clearDraft, loadDraft, saveDraft } from '@/lib/drafts';
import { frenchError, isNetworkError, OFFLINE_MESSAGE } from '@/lib/errors';
import { centsToInput, formatBudget, parseEurosToCents } from '@/lib/format';
import { placeLabel, rememberPlace, type Place } from '@/lib/location';
import { detectReference } from '@/lib/refs';
import { getBrowserSupabase } from '@/lib/supabase/client';
import type { RequestDetail } from '@/lib/data/requests';
import { newId } from '@/lib/uuid';

type CriterionState = { value: string; required: boolean };

export type RequestDraft = {
  requestId: string;
  title: string;
  budget: string;
  place: Place | null;
  category: CategoryId | null;
  categoryTouched: boolean;
  reference: string;
  referenceStrict: boolean;
  brand: string;
  brandStrict: boolean;
  criteria: Record<string, CriterionState>;
  conditions: ConditionId[];
  radius: number;
  availability: string[];
  availabilityNote: string;
  endDate: string;
  description: string;
  photo: PickedPhoto | null;
  existingPhotoPath: string | null;
};

type Step = 'essentiel' | 'precisions' | 'apercu';
const DRAFT_KEY = 'demande';

function isoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
function addDays(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return isoDate(d);
}

function emptyDraft(place: Place | null): RequestDraft {
  return {
    requestId: newId(),
    title: '',
    budget: '',
    place,
    category: null,
    categoryTouched: false,
    reference: '',
    referenceStrict: true,
    brand: '',
    brandStrict: false,
    criteria: {},
    conditions: [...DEFAULT_CONDITIONS],
    radius: 30,
    availability: [],
    availabilityNote: '',
    endDate: addDays(30),
    description: '',
    photo: null,
    existingPhotoPath: null,
  };
}

function fromRequest(r: RequestDetail, place: Place | null): RequestDraft {
  const criteria: Record<string, CriterionState> = {};
  for (const c of r.criteria ?? []) criteria[c.key] = { value: String(c.value), required: Boolean(c.required) };
  return {
    requestId: r.id,
    title: r.title,
    budget: centsToInput(r.budget_cents),
    place,
    category: r.category as CategoryId,
    categoryTouched: true,
    reference: r.reference ?? '',
    referenceStrict: r.reference_strict,
    brand: r.brand ?? '',
    brandStrict: r.brand_strict,
    criteria,
    conditions: r.accepted_conditions as ConditionId[],
    radius: r.radius_km,
    availability: r.availability ?? [],
    availabilityNote: r.availability_note ?? '',
    endDate: isoDate(new Date(r.expires_at)),
    description: r.description ?? '',
    photo: null,
    existingPhotoPath: r.photo_path,
  };
}

function defaultRequired(def: CriterionDef): boolean {
  return def.kind === 'tri' || def.kind === 'boolean' || def.key === 'mount' || def.key.endsWith('_cm');
}

/** Critères tels qu'enregistrés en base (valeurs vides ignorées, « peu importe » conservé). */
export function buildCriteria(category: CategoryId | null, criteria: Record<string, CriterionState>): RequestCriterion[] {
  if (!category) return [];
  const out: RequestCriterion[] = [];
  for (const def of CRITERIA[category]) {
    const c = criteria[def.key];
    if (!c || c.value === '') continue;
    if (def.kind === 'tri') {
      out.push({ key: def.key, value: c.value, required: c.value === 'indifferent' ? false : c.required });
    } else if (def.kind === 'number') {
      const n = Number(c.value.replace(',', '.'));
      if (!Number.isFinite(n) || n <= 0) continue;
      out.push({ key: def.key, value: n, required: c.required, ...(def.tolerance ? { tolerance: def.tolerance } : {}) });
    } else if (def.kind === 'boolean') {
      if (c.value === 'true') out.push({ key: def.key, value: true, required: c.required });
    } else {
      const v = def.key === 'focal' ? c.value.replace(/\s*mm\s*$/i, '').trim() : c.value.trim();
      if (v) out.push({ key: def.key, value: v, required: c.required });
    }
  }
  return out;
}

type Errors = Partial<Record<'title' | 'budget' | 'place' | 'endDate' | 'conditions', string>>;

function validateEssentials(d: RequestDraft): Errors {
  const e: Errors = {};
  if (d.title.trim().length < 3) e.title = 'Décrivez l’objet en quelques mots (3 caractères minimum).';
  const cents = parseEurosToCents(d.budget);
  if (cents == null) e.budget = 'Indiquez votre budget en euros, par exemple 120.';
  else if (cents < 100 || cents > 5000000) e.budget = 'Le budget doit être compris entre 1 € et 50 000 €.';
  if (!d.place) e.place = 'Choisissez votre commune dans la liste.';
  return e;
}

function validatePrecisions(d: RequestDraft): Errors {
  const e: Errors = {};
  if (!d.conditions.length) e.conditions = 'Acceptez au moins un état.';
  if (!d.endDate || d.endDate < addDays(1) || d.endDate > addDays(90)) e.endDate = 'Choisissez une date entre demain et dans 90 jours.';
  return e;
}

export function RequestWizard({
  viewerId,
  defaultPlace,
  initial,
}: {
  viewerId: string | null;
  defaultPlace: Place | null;
  initial?: RequestDetail;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const mode = initial ? 'edit' : 'create';
  const step = (['essentiel', 'precisions', 'apercu'].includes(params.get('etape') ?? '') ? params.get('etape') : 'essentiel') as Step;
  const [draft, setDraft] = useState<RequestDraft | null>(null);
  const [restored, setRestored] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState<{ text: string; offline: boolean } | null>(null);
  const [locateMsg, setLocateMsg] = useState<string | null>(null);
  const communeRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const draftKey = mode === 'edit' ? `${DRAFT_KEY}:${initial!.id}` : DRAFT_KEY;

  // Chargement du brouillon (retour arrière, connexion demandée, coupure réseau), une seule fois :
  // les propriétés venant du serveur changent d'identité à chaque rendu et ne doivent pas l'écraser.
  useEffect(() => {
    let alive = true;
    (async () => {
      const saved = await loadDraft<RequestDraft>(draftKey);
      if (!alive) return;
      if (saved && saved.requestId) {
        setDraft({ ...emptyDraft(defaultPlace), ...saved });
        setRestored(mode === 'create' && Boolean(saved.title));
      } else {
        setDraft(initial ? fromRequest(initial, defaultPlace) : emptyDraft(defaultPlace));
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey]);

  // Sauvegarde automatique.
  useEffect(() => {
    if (!draft) return;
    const t = setTimeout(() => saveDraft(draftKey, draft), 300);
    return () => clearTimeout(t);
  }, [draft, draftKey]);

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [step]);

  const update = useCallback((patch: Partial<RequestDraft>) => setDraft((d) => (d ? { ...d, ...patch } : d)), []);

  const goStep = (s: Step) => {
    if (draft) saveDraft(draftKey, draft);
    const q = new URLSearchParams(params.toString());
    if (s === 'essentiel') q.delete('etape');
    else q.set('etape', s);
    router.push(`?${q.toString()}`, { scroll: false });
  };

  const detectedRef = useMemo(() => (draft && !draft.reference ? detectReference(draft.title) : null), [draft]);

  if (!draft) {
    return <p className="py-10 text-encre-3">Chargement…</p>;
  }

  const category = draft.category;
  const cents = parseEurosToCents(draft.budget);

  function next(target: Step) {
    if (!draft) return;
    const e = target === 'apercu' ? { ...validateEssentials(draft), ...validatePrecisions(draft) } : validateEssentials(draft);
    setErrors(e);
    if (Object.keys(e).length) {
      const firstPrecision = e.endDate || e.conditions;
      if (firstPrecision && !e.title && !e.budget && !e.place && step !== 'precisions') goStep('precisions');
      else if ((e.title || e.budget || e.place) && step !== 'essentiel') goStep('essentiel');
      return;
    }
    goStep(target);
  }

  async function publish() {
    if (!draft) return;
    const e = { ...validateEssentials(draft), ...validatePrecisions(draft) };
    setErrors(e);
    if (Object.keys(e).length) {
      goStep(e.title || e.budget || e.place ? 'essentiel' : 'precisions');
      return;
    }
    await saveDraft(draftKey, draft);
    if (!viewerId) {
      router.push(`/connexion?suite=${encodeURIComponent('/chercher?etape=apercu')}`);
      return;
    }
    setBusy(true);
    setSubmitError(null);
    const supabase = getBrowserSupabase();
    try {
      let photoPath = draft.photo?.uploadedPath ?? draft.existingPhotoPath ?? null;
      if (draft.photo && !draft.photo.uploadedPath) {
        photoPath = `${viewerId}/${draft.requestId}-${draft.photo.id.slice(0, 8)}.jpg`;
        const { error } = await supabase.storage.from('request-photos').upload(photoPath, draft.photo.blob, { contentType: 'image/jpeg', upsert: false });
        if (error && !/exist|duplicate/i.test(error.message)) throw error;
        const withPath = { ...draft, photo: { ...draft.photo, uploadedPath: photoPath } };
        setDraft(withPath);
        await saveDraft(draftKey, withPath);
      }
      const row = {
        category: draft.category ?? 'autre',
        title: draft.title.trim(),
        brand: draft.brand.trim() || null,
        reference: draft.reference.trim() || null,
        reference_strict: draft.referenceStrict,
        brand_strict: draft.brandStrict,
        description: draft.description.trim() || null,
        budget_cents: cents!,
        commune_insee: draft.place!.insee,
        radius_km: draft.radius,
        accepted_conditions: draft.conditions,
        criteria: buildCriteria(draft.category, draft.criteria),
        availability: draft.availability,
        availability_note: draft.availabilityNote.trim() || null,
        photo_path: photoPath,
        expires_at: new Date(`${draft.endDate}T23:59:00`).toISOString(),
      };
      if (mode === 'edit') {
        const { error } = await supabase.from('requests').update(row).eq('id', draft.requestId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('requests').insert({ ...row, id: draft.requestId, buyer_id: viewerId });
        if (error && error.code !== '23505') throw error;
      }
      rememberPlace(draft.place);
      await clearDraft(draftKey);
      router.push(mode === 'edit' ? `/espace/demandes/${draft.requestId}?modifiee=1` : `/demandes/${draft.requestId}?publiee=1`);
      router.refresh();
    } catch (err) {
      setSubmitError({ text: isNetworkError(err) ? OFFLINE_MESSAGE : frenchError(err), offline: isNetworkError(err) });
      setBusy(false);
    }
  }

  const stepIndex = step === 'essentiel' ? 1 : step === 'precisions' ? 2 : 3;

  return (
    <div className="mx-auto max-w-2xl">
      <p className="kicker text-encre-3">
        {mode === 'edit' ? 'Modifier ma recherche' : 'Je cherche un objet'} · Étape {stepIndex} sur 3
      </p>

      {restored && step === 'essentiel' ? (
        <div className="notice mt-4 flex flex-wrap items-center justify-between gap-2">
          <p>Nous avons retrouvé votre brouillon.</p>
          <button
            type="button"
            className="btn-quiet !min-h-9 text-sm"
            onClick={async () => {
              await clearDraft(draftKey);
              setDraft(emptyDraft(defaultPlace));
              setRestored(false);
            }}
          >
            Recommencer
          </button>
        </div>
      ) : null}

      {step === 'essentiel' ? (
        <section aria-labelledby="titre-etape">
          <h1 id="titre-etape" ref={headingRef} tabIndex={-1} className="mt-2 font-display text-[2.25rem] font-extrabold leading-[1.02] tracking-[-0.03em] outline-none md:text-[2.75rem]">
            Que cherchez-vous&nbsp;?
          </h1>
          <p className="mt-2 text-encre-2">Trois informations suffisent pour commencer. Vous pourrez préciser ensuite.</p>

          <div className="mt-8 space-y-6">
            <div>
              <label htmlFor="titre" className="field-label">
                L’objet recherché
              </label>
              <input
                id="titre"
                className="input"
                value={draft.title}
                maxLength={90}
                autoComplete="off"
                placeholder={category ? `Ex. ${CATEGORY_BY_ID[category].example}` : 'Ex. Boulonneuse Makita DTW285'}
                aria-invalid={errors.title ? true : undefined}
                aria-describedby="titre-aide"
                onChange={(e) => {
                  const title = e.target.value;
                  const detected = detectCategory(title);
                  update({ title, ...(draft.categoryTouched ? {} : { category: detected }) });
                }}
              />
              {errors.title ? (
                <p className="field-error">{errors.title}</p>
              ) : (
                <p id="titre-aide" className="field-help">
                  Le nom de l’objet, avec la marque ou la référence si vous la connaissez.
                </p>
              )}
              {detectedRef ? (
                <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md bg-papier px-3 py-2.5 text-sm">
                  <span>
                    Référence repérée : <strong>{detectedRef}</strong>
                  </span>
                  <button type="button" className="link font-semibold text-sapin" onClick={() => update({ reference: detectedRef, referenceStrict: true })}>
                    L’exiger
                  </button>
                </div>
              ) : null}
            </div>

            <fieldset>
              <legend className="field-label">Catégorie</legend>
              <div className="flex flex-wrap gap-2">
                {CATEGORIES.map((c) => (
                  <label key={c.id} className="choice">
                    <input type="radio" name="categorie" value={c.id} checked={category === c.id} onChange={() => update({ category: c.id, categoryTouched: true })} />
                    {c.label}
                  </label>
                ))}
              </div>
              {!category ? <p className="field-help">Choisissez-en une : elle adapte les précisions proposées.</p> : null}
            </fieldset>

            <div>
              <label htmlFor="budget" className="field-label">
                Votre budget maximum
              </label>
              <div className="relative max-w-[14rem]">
                <input
                  id="budget"
                  className="input pr-10 text-lg font-semibold tabular"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="120"
                  value={draft.budget}
                  aria-invalid={errors.budget ? true : undefined}
                  onChange={(e) => update({ budget: e.target.value.replace(/[^\d,.\s]/g, '').slice(0, 9) })}
                />
                <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-encre-3">€</span>
              </div>
              {errors.budget ? <p className="field-error">{errors.budget}</p> : <p className="field-help">Les vendeurs voient ce montant et proposent leur prix.</p>}
            </div>

            <div>
              <CommuneInput
                value={draft.place}
                onChange={(p) => update({ place: p })}
                label="Votre commune"
                error={errors.place}
                inputRef={communeRef}
                required
              />
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <LocateButton
                  className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-encre-2 hover:text-encre"
                  onLocated={(p) => {
                    update({ place: p });
                    setLocateMsg(null);
                  }}
                  onError={(m) => {
                    setLocateMsg(m);
                    communeRef.current?.focus();
                  }}
                />
                <span className="text-sm text-encre-3" role="status">
                  {locateMsg ?? 'Seule la commune est affichée, jamais votre adresse.'}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-10 flex flex-col gap-3 sm:flex-row sm:items-center">
            <button type="button" className="btn btn-primary sm:px-8" onClick={() => next('apercu')}>
              Voir l’aperçu
              <Icon name="arrowRight" className="size-5" />
            </button>
            <button type="button" className="btn-quiet" onClick={() => next('precisions')}>
              Ajouter des précisions (référence, état, rayon…)
            </button>
          </div>
        </section>
      ) : null}

      {step === 'precisions' ? (
        <section aria-labelledby="titre-etape">
          <h1 id="titre-etape" ref={headingRef} tabIndex={-1} className="mt-2 font-display text-[2.25rem] font-extrabold leading-[1.02] tracking-[-0.03em] outline-none md:text-[2.75rem]">
            Précisez si besoin
          </h1>
          <p className="mt-2 text-encre-2">
            Tout est facultatif. <strong>Exigé</strong> : l’objet doit correspondre. <strong>Souhaité</strong> : un plus, sans exclure les autres
            objets.
          </p>

          <div className="mt-8 space-y-9">
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label htmlFor="reference" className="field-label">
                  Référence ou modèle
                </label>
                <input id="reference" className="input" value={draft.reference} maxLength={60} placeholder="Ex. DTW285" autoComplete="off" onChange={(e) => update({ reference: e.target.value })} />
                {draft.reference.trim() ? (
                  <RequirementToggle
                    name="ref-req"
                    required={draft.referenceStrict}
                    onChange={(v) => update({ referenceStrict: v })}
                    requiredLabel="Ce modèle précisément"
                    preferredLabel="Un équivalent convient"
                  />
                ) : (
                  <p className="field-help">Une différence d’espace ou de tiret n’empêche pas de trouver l’objet.</p>
                )}
              </div>
              <div>
                <label htmlFor="marque" className="field-label">
                  Marque
                </label>
                <input id="marque" className="input" value={draft.brand} maxLength={60} placeholder="Ex. Makita" autoComplete="off" onChange={(e) => update({ brand: e.target.value })} />
                {draft.brand.trim() ? <RequirementToggle name="brand-req" required={draft.brandStrict} onChange={(v) => update({ brandStrict: v })} /> : null}
              </div>
            </div>

            {category && CRITERIA[category].length ? (
              <fieldset>
                <legend className="font-display text-xl font-bold">Spécificités · {categoryLabel(category)}</legend>
                {category === 'vetements' ? (
                  <p className="mt-1 text-sm text-encre-2">Indiquez les mesures réelles du vêtement, prises à plat : elles comptent plus que la taille de l’étiquette.</p>
                ) : null}
                <div className="mt-4 grid gap-6 sm:grid-cols-2">
                  {CRITERIA[category].map((def) => (
                    <CriterionField
                      key={def.key}
                      def={def}
                      state={draft.criteria[def.key]}
                      onChange={(s) => update({ criteria: { ...draft.criteria, [def.key]: s } })}
                    />
                  ))}
                </div>
              </fieldset>
            ) : null}

            <fieldset>
              <legend className="field-label">États acceptés</legend>
              <div className="flex flex-wrap gap-2">
                {CONDITIONS.map((c) => {
                  const checked = draft.conditions.includes(c.id);
                  return (
                    <label key={c.id} className="choice" title={c.hint}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => update({ conditions: checked ? draft.conditions.filter((x) => x !== c.id) : [...draft.conditions, c.id] })}
                      />
                      {c.label}
                    </label>
                  );
                })}
              </div>
              {errors.conditions ? <p className="field-error">{errors.conditions}</p> : null}
            </fieldset>

            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label htmlFor="rayon" className="field-label">
                  Jusqu’où pouvez-vous vous déplacer ?
                </label>
                <select id="rayon" className="input" value={draft.radius} onChange={(e) => update({ radius: Number(e.target.value) })}>
                  {RADIUS_OPTIONS.map((r) => (
                    <option key={r} value={r}>
                      {r} km autour de {draft.place?.name ?? 'ma commune'}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="fin" className="field-label">
                  Recherche active jusqu’au
                </label>
                <input id="fin" type="date" className="input" min={addDays(1)} max={addDays(90)} value={draft.endDate} onChange={(e) => update({ endDate: e.target.value })} aria-invalid={errors.endDate ? true : undefined} />
                {errors.endDate ? <p className="field-error">{errors.endDate}</p> : <p className="field-help">Vous pourrez la prolonger.</p>}
              </div>
            </div>

            <fieldset>
              <legend className="field-label">Vos disponibilités pour la remise</legend>
              <div className="flex flex-wrap gap-2">
                {AVAILABILITY.map((a) => {
                  const checked = draft.availability.includes(a.id);
                  return (
                    <label key={a.id} className="choice">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => update({ availability: checked ? draft.availability.filter((x) => x !== a.id) : [...draft.availability, a.id] })}
                      />
                      {a.label}
                    </label>
                  );
                })}
              </div>
              <label htmlFor="dispo-note" className="sr-only">
                Précision sur vos disponibilités
              </label>
              <input id="dispo-note" className="input mt-3" maxLength={200} placeholder="Ex. après 18 h, ou le samedi matin" value={draft.availabilityNote} onChange={(e) => update({ availabilityNote: e.target.value })} />
            </fieldset>

            <div>
              <label htmlFor="description" className="field-label">
                Autres précisions <span className="font-normal text-encre-3">(facultatif)</span>
              </label>
              <textarea id="description" className="input" maxLength={1200} value={draft.description} placeholder="Usage prévu, accessoires souhaités, couleur…" onChange={(e) => update({ description: e.target.value })} />
            </div>

            <PhotoPicker
              label="Photo de référence (facultatif)"
              help="Une image du modèle recherché aide les vendeurs. Elle sera présentée comme « Photo de référence »."
              photos={draft.photo ? [draft.photo] : []}
              onChange={(p) => update({ photo: p[0] ?? null })}
              max={1}
              showCamera={false}
              galleryLabel="Ajouter une photo"
            />
          </div>

          <div className="mt-10 flex flex-col-reverse gap-3 sm:flex-row sm:items-center">
            <button type="button" className="btn-quiet" onClick={() => goStep('essentiel')}>
              Retour
            </button>
            <button type="button" className="btn btn-primary sm:ml-auto sm:px-8" onClick={() => next('apercu')}>
              Voir l’aperçu
              <Icon name="arrowRight" className="size-5" />
            </button>
          </div>
        </section>
      ) : null}

      {step === 'apercu' ? (
        <section aria-labelledby="titre-etape">
          <h1 id="titre-etape" ref={headingRef} tabIndex={-1} className="mt-2 font-display text-[2.25rem] font-extrabold leading-[1.02] tracking-[-0.03em] outline-none md:text-[2.75rem]">
            Votre demande, telle qu’elle apparaîtra
          </h1>
          <RequestPreview draft={draft} />

          <p className="mt-6 text-sm text-encre-2">
            Votre recherche reste visible jusqu’à la date choisie. Nous vous prévenons dès qu’une personne vous fait une offre. Les membres qui
            rangent un objet compatible dans leur placard reçoivent une alerte, sans voir vos coordonnées.
          </p>

          {submitError ? (
            <div className={`notice ${submitError.offline ? 'notice-warn' : 'notice-error'} mt-6`} role="alert">
              <p>{submitError.text}</p>
              <button type="button" className="btn btn-secondary btn-sm mt-3" onClick={publish}>
                <Icon name="refresh" className="size-4" />
                Réessayer
              </button>
            </div>
          ) : null}

          <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:items-center">
            <button type="button" className="btn-quiet" onClick={() => goStep('precisions')}>
              Modifier les précisions
            </button>
            <button type="button" className="btn btn-primary sm:ml-auto sm:px-8" onClick={publish} disabled={busy}>
              {busy ? 'Publication…' : mode === 'edit' ? 'Enregistrer les modifications' : viewerId ? 'Publier ma recherche' : 'Publier ma recherche'}
            </button>
          </div>
          {!viewerId ? (
            <p className="mt-3 text-sm text-encre-3 sm:text-right">
              Vous allez vous connecter ou créer un compte : votre demande est conservée.{' '}
              <Link href="/inscription?suite=%2Fchercher%3Fetape%3Dapercu" className="link">
                Créer un compte
              </Link>
            </p>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

function RequirementToggle({
  name,
  required,
  onChange,
  requiredLabel = 'Exigé',
  preferredLabel = 'Souhaité',
}: {
  name: string;
  required: boolean;
  onChange: (v: boolean) => void;
  requiredLabel?: string;
  preferredLabel?: string;
}) {
  return (
    <div className="mt-2 inline-flex rounded-full border border-trait-fort bg-papier p-0.5 text-sm" role="radiogroup" aria-label="Importance">
      {[
        { v: true, label: requiredLabel },
        { v: false, label: preferredLabel },
      ].map((o) => (
        <label key={String(o.v)} className={`relative cursor-pointer rounded-full px-3 py-1.5 font-medium ${required === o.v ? 'bg-encre text-papier' : 'text-encre-2'}`}>
          <input type="radio" name={name} className="sr-only" checked={required === o.v} onChange={() => onChange(o.v)} />
          {o.label}
        </label>
      ))}
    </div>
  );
}

function CriterionField({ def, state, onChange }: { def: CriterionDef; state?: CriterionState; onChange: (s: CriterionState) => void }) {
  const value = state?.value ?? '';
  const required = state?.required ?? defaultRequired(def);
  const id = `critere-${def.key}`;
  if (def.kind === 'tri') {
    return (
      <fieldset>
        <legend className="field-label">{def.label}</legend>
        <div className="flex flex-wrap gap-2">
          {def.options!.map((o) => (
            <label key={o.value} className="choice">
              <input type="radio" name={id} checked={(value || 'indifferent') === o.value} onChange={() => onChange({ value: o.value, required: o.value !== 'indifferent' })} />
              {o.value === 'indifferent' ? 'Peu importe' : `${o.label} ${def.label.toLowerCase()}`}
            </label>
          ))}
        </div>
        {value && value !== 'indifferent' ? <RequirementToggle name={`${id}-req`} required={required} onChange={(v) => onChange({ value, required: v })} /> : null}
      </fieldset>
    );
  }
  if (def.kind === 'boolean') {
    return (
      <div>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 font-medium">
          <input type="checkbox" className="size-5 accent-[var(--color-sapin)]" checked={value === 'true'} onChange={(e) => onChange({ value: e.target.checked ? 'true' : '', required: true })} />
          {def.label}
        </label>
      </div>
    );
  }
  return (
    <div>
      <label htmlFor={id} className="field-label">
        {def.label}
        {def.unit ? <span className="font-normal text-encre-3"> ({def.unit})</span> : null}
      </label>
      {def.kind === 'select' ? (
        <select id={id} className="input" value={value} onChange={(e) => onChange({ value: e.target.value, required })}>
          <option value="">Indifférent</option>
          {def.options!.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      ) : (
        <input
          id={id}
          className={`input ${def.kind === 'number' ? 'tabular' : ''}`}
          inputMode={def.kind === 'number' ? 'decimal' : undefined}
          placeholder={def.placeholder}
          value={value}
          maxLength={40}
          onChange={(e) => onChange({ value: def.kind === 'number' ? e.target.value.replace(/[^\d,.]/g, '') : e.target.value, required })}
        />
      )}
      {def.help ? <p className="field-help">{def.help}{def.tolerance ? ` Tolérance : ± ${def.tolerance} ${def.unit}.` : ''}</p> : null}
      {value ? <RequirementToggle name={`${id}-req`} required={required} onChange={(v) => onChange({ value, required: v })} /> : null}
    </div>
  );
}

/** Les états par défaut (tout sauf « pour pièces ») ne sont pas affichés comme une exigence. */
function sameConditions(list: string[]): boolean {
  return list.length === DEFAULT_CONDITIONS.length && DEFAULT_CONDITIONS.every((c) => list.includes(c));
}

function RequestPreview({ draft }: { draft: RequestDraft }) {
  const cents = parseEurosToCents(draft.budget) ?? 0;
  const criteria = buildCriteria(draft.category, draft.criteria);
  const required = [
    draft.reference.trim() && draft.referenceStrict ? `Référence ${draft.reference.trim()}` : null,
    draft.brand.trim() && draft.brandStrict ? `Marque ${draft.brand.trim()}` : null,
    ...criteria.filter((c) => c.required).map((c) => criterionValueLabel(draft.category, c)),
    !sameConditions(draft.conditions) ? `État : ${draft.conditions.map((c) => conditionLabel(c).toLowerCase()).join(', ')}` : null,
  ].filter(Boolean) as string[];
  const preferred = [
    draft.reference.trim() && !draft.referenceStrict ? `Référence ${draft.reference.trim()} ou équivalent` : null,
    draft.brand.trim() && !draft.brandStrict ? `Marque ${draft.brand.trim()}` : null,
    ...criteria.filter((c) => !c.required).map((c) => criterionValueLabel(draft.category, c)),
  ].filter(Boolean) as string[];
  const photoUrl = useMemo(() => (draft.photo ? URL.createObjectURL(draft.photo.blob) : null), [draft.photo]);
  useEffect(() => () => {
    if (photoUrl) URL.revokeObjectURL(photoUrl);
  }, [photoUrl]);

  return (
    <div className="annonce mt-6 p-5 sm:p-7">
      <div className={photoUrl ? 'grid gap-5 sm:grid-cols-[1fr_11rem]' : ''}>
        <div>
          <p className="kicker">
            Recherché <span className="text-encre-3">· {categoryLabel(draft.category)}</span>
          </p>
          <p className="mt-2 font-display text-[1.75rem] font-bold leading-[1.1]">{draft.title.trim() || 'Votre objet'}</p>
          <div className="annonce-tear my-4" />
          <p className="text-xs font-medium uppercase tracking-[0.08em] text-encre-3">Budget</p>
          <p className="font-display text-3xl font-extrabold tabular">{formatBudget(cents)}</p>
          <p className="mt-2 flex items-center gap-1.5 text-sm text-encre-2">
            <Icon name="pin" className="size-4" />
            {draft.place ? `${placeLabel(draft.place)} · se déplace jusqu’à ${draft.radius} km` : 'Commune à préciser'}
          </p>
        </div>
        {photoUrl ? (
          <div className="relative overflow-hidden rounded-[2px]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photoUrl} alt="Photo de référence" className="aspect-square w-full object-cover" />
            <span className="photo-tag">Photo de référence</span>
          </div>
        ) : null}
      </div>
      {required.length || preferred.length ? (
        <div className="mt-5 grid gap-4 border-t border-trait pt-4 sm:grid-cols-2">
          {required.length ? (
            <div>
              <p className="kicker">Exigences</p>
              <ul className="mt-2 space-y-1 text-sm">
                {required.map((l) => (
                  <li key={l} className="flex gap-2">
                    <Icon name="check" className="mt-0.5 size-4 shrink-0 text-sapin" strokeWidth={2} />
                    {l}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {preferred.length ? (
            <div>
              <p className="kicker text-encre-3">Préférences</p>
              <ul className="mt-2 space-y-1 text-sm text-encre-2">
                {preferred.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
