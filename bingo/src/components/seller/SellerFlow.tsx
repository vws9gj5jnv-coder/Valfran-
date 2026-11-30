'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import { CommuneInput } from '@/components/location/CommuneInput';
import { LocateButton } from '@/components/location/LocateButton';
import type { PickedPhoto } from '@/components/photos/PhotoPicker';
import { CATEGORIES, categoryLabel, detectCategory, type CategoryId } from '@/lib/categories';
import { clearDraft, loadDraft, saveDraft } from '@/lib/drafts';
import { frenchError, isNetworkError, OFFLINE_MESSAGE } from '@/lib/errors';
import { formatBudget, formatFreshness } from '@/lib/format';
import { PhotoError, preparePhoto } from '@/lib/images';
import { placeLabel, rememberPlace, type Place } from '@/lib/location';
import { explainParts, type Evaluation } from '@/lib/match';
import { detectReference, inferAttributes } from '@/lib/refs';
import { getBrowserSupabase } from '@/lib/supabase/client';
import { newId } from '@/lib/uuid';

export type ObjectDraft = {
  title: string;
  reference: string;
  brand: string;
  category: CategoryId | null;
  categoryChosen: boolean;
  photo: PickedPhoto | null;
  recognized: { name: string; brand: string | null; reference: string | null; confidence: string } | null;
  place: Place | null;
  radius: number;
};

type Match = {
  id: string;
  category: string;
  title: string;
  reference: string | null;
  budget_cents: number;
  commune_name: string;
  department: string;
  photo_path: string | null;
  created_at: string;
  buyer_name: string;
  distance_km: number | null;
  score: number;
  evaluation: Evaluation;
};

type Step = 'depart' | 'identifier' | 'resultats' | 'placard';
export const OBJECT_DRAFT_KEY = 'objet';
const RADII = [20, 50, 100];

function emptyDraft(place: Place | null): ObjectDraft {
  return { title: '', reference: '', brand: '', category: null, categoryChosen: false, photo: null, recognized: null, place, radius: 20 };
}

/** Taille réduite pour la reconnaissance : moins de données envoyées, réponse plus rapide. */
async function smallCopy(blob: Blob): Promise<Blob> {
  const file = new File([blob], 'photo.jpg', { type: 'image/jpeg' });
  return (await preparePhoto(file, 1280)).blob;
}

type SearchQuery = {
  title: string;
  reference: string;
  brand: string;
  category: CategoryId | null;
  categoryChosen: boolean;
  lat: number | null;
  lon: number | null;
  radius: number;
};

async function fetchMatches(q: SearchQuery): Promise<{ matches: Match[] | null; error: string | null }> {
  const attrs = inferAttributes(`${q.title} ${q.reference}`);
  const call = (category: string | null) =>
    getBrowserSupabase().rpc('match_requests', {
      p_title: q.title || q.reference,
      p_reference: q.reference || null,
      p_brand: q.brand || null,
      p_category: category,
      p_attributes: attrs,
      p_condition: null,
      p_lat: q.lat,
      p_lon: q.lon,
      p_radius_km: q.lat != null ? q.radius : 20,
      p_limit: 30,
    });
  try {
    let { data, error } = await call(q.category);
    if (error) throw error;
    if ((data ?? []).length === 0 && q.category && !q.categoryChosen) {
      ({ data, error } = await call(null));
      if (error) throw error;
    }
    return { matches: (data ?? []) as Match[], error: null };
  } catch (e) {
    return { matches: null, error: isNetworkError(e) ? 'La connexion a été interrompue. Votre saisie est conservée : réessayez.' : frenchError(e) };
  }
}

export function SellerFlow({ viewerId, defaultPlace, recognitionEnabled }: { viewerId: string | null; defaultPlace: Place | null; recognitionEnabled: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const raw = params.get('etape');
  const step: Step = raw === 'identifier' || raw === 'resultats' || raw === 'placard' ? raw : 'depart';
  const [draft, setDraft] = useState<ObjectDraft | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [analysing, setAnalysing] = useState(false);
  const [proposal, setProposal] = useState<ObjectDraft['recognized'] | null>(null);
  const [locateMsg, setLocateMsg] = useState<string | null>(null);
  const [inputError, setInputError] = useState<string | null>(null);
  const [result, setResult] = useState<{ key: string; matches: Match[] | null; error: string | null } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [closet, setCloset] = useState<{ state: 'idle' | 'saving' | 'saved'; itemId?: string; error?: string }>({ state: 'idle' });
  const nameRef = useRef<HTMLInputElement>(null);
  const communeRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let alive = true;
    loadDraft<ObjectDraft>(OBJECT_DRAFT_KEY).then((saved) => {
      if (!alive) return;
      setDraft(saved ? { ...emptyDraft(defaultPlace), ...saved, place: saved.place ?? defaultPlace } : emptyDraft(defaultPlace));
    });
    return () => {
      alive = false;
    };
    // Chargement unique : la commune par défaut vient du serveur et change d'identité à chaque rendu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!draft) return;
    const t = setTimeout(() => saveDraft(OBJECT_DRAFT_KEY, draft), 250);
    return () => clearTimeout(t);
  }, [draft]);

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
    if (step === 'identifier') setTimeout(() => nameRef.current?.focus(), 50);
  }, [step]);

  const update = useCallback((patch: Partial<ObjectDraft>) => setDraft((d) => (d ? { ...d, ...patch } : d)), []);

  const go = useCallback(
    (s: Step) => {
      setDraft((d) => {
        if (d) saveDraft(OBJECT_DRAFT_KEY, d);
        return d;
      });
      router.push(s === 'depart' ? '/proposer' : `/proposer?etape=${s}`, { scroll: false });
    },
    [router],
  );

  // Recherche des demandes compatibles : la clé décrit la recherche, le résultat est dérivé.
  const searchKey =
    step === 'resultats' && draft && (draft.title || draft.reference)
      ? JSON.stringify({
          title: draft.title,
          reference: draft.reference,
          brand: draft.brand,
          category: draft.category,
          categoryChosen: draft.categoryChosen,
          lat: draft.place?.lat ?? null,
          lon: draft.place?.lon ?? null,
          radius: draft.radius,
          attempt,
        })
      : null;

  useEffect(() => {
    if (!searchKey) return;
    let alive = true;
    fetchMatches(JSON.parse(searchKey) as SearchQuery).then((r) => {
      if (alive) setResult({ key: searchKey, ...r });
    });
    return () => {
      alive = false;
    };
  }, [searchKey]);

  const current = result && result.key === searchKey ? result : null;
  const matches = current?.matches ?? null;
  const searchError = current?.error ?? null;
  const searching = Boolean(searchKey) && !current;

  async function onPhoto(files: FileList | null) {
    const file = files?.[0];
    if (!file || !draft) return;
    setPhotoError(null);
    try {
      const p = await preparePhoto(file);
      const photo: PickedPhoto = { id: newId(), blob: p.blob, width: p.width, height: p.height };
      const next = { ...draft, photo, recognized: null };
      setDraft(next);
      await saveDraft(OBJECT_DRAFT_KEY, next);
      go('identifier');
      if (recognitionEnabled) analyse(photo);
    } catch (e) {
      setPhotoError(e instanceof PhotoError ? e.message : 'Impossible d’utiliser cette photo. Essayez-en une autre, ou saisissez le nom de l’objet.');
    }
  }

  async function analyse(photo: PickedPhoto) {
    setAnalysing(true);
    setProposal(null);
    try {
      const body = new FormData();
      body.append('photo', await smallCopy(photo.blob), 'photo.jpg');
      const res = await fetch('/api/reconnaissance', { method: 'POST', body });
      const json = await res.json();
      if (json?.ok && json.result) {
        const r = json.result;
        setProposal({ name: r.object_name, brand: r.brand, reference: r.reference, confidence: r.confidence });
        setDraft((d) => (d && !d.categoryChosen && r.category ? { ...d, category: r.category } : d));
      }
    } catch {
      // Silencieux : la saisie manuelle reste disponible.
    } finally {
      setAnalysing(false);
    }
  }

  function acceptProposal() {
    if (!draft || !proposal) return;
    const next: ObjectDraft = {
      ...draft,
      title: [proposal.name, proposal.brand].filter(Boolean).join(' '),
      brand: proposal.brand ?? '',
      reference: proposal.reference ?? '',
      recognized: proposal,
    };
    setDraft(next);
    setProposal(null);
    if (!next.place) {
      setTimeout(() => communeRef.current?.focus(), 50);
      return;
    }
    go('resultats');
  }

  function submitIdentify(e?: React.FormEvent) {
    e?.preventDefault();
    if (!draft) return;
    if ((draft.title + draft.reference).trim().length < 2) {
      setInputError('Indiquez le nom de l’objet ou sa référence.');
      nameRef.current?.focus();
      return;
    }
    setInputError(null);
    if (draft.place) rememberPlace(draft.place);
    go('resultats');
  }

  async function saveToCloset() {
    if (!draft) return;
    await saveDraft(OBJECT_DRAFT_KEY, draft);
    if (!viewerId) {
      router.push(`/connexion?suite=${encodeURIComponent('/proposer?etape=placard')}`);
      return;
    }
    setCloset({ state: 'saving' });
    const supabase = getBrowserSupabase();
    try {
      const itemId = newId();
      const paths: string[] = [];
      if (draft.photo) {
        const path = `${viewerId}/${itemId}.jpg`;
        const { error } = await supabase.storage.from('item-photos').upload(path, draft.photo.blob, { contentType: 'image/jpeg' });
        if (error) throw error;
        paths.push(path);
      }
      const { error } = await supabase.from('items').insert({
        id: itemId,
        owner_id: viewerId,
        title: (draft.title || draft.reference).trim().slice(0, 90),
        brand: draft.brand || null,
        reference: draft.reference || null,
        category: draft.category,
        attributes: inferAttributes(`${draft.title} ${draft.reference}`),
        photo_paths: paths,
        commune_insee: draft.place?.insee ?? null,
        in_closet: true,
        alerts_enabled: true,
      });
      if (error) throw error;
      await clearDraft(OBJECT_DRAFT_KEY);
      setCloset({ state: 'saved', itemId });
    } catch (e) {
      setCloset({ state: 'idle', error: isNetworkError(e) ? OFFLINE_MESSAGE : frenchError(e) });
    }
  }

  async function propose(m: Match) {
    if (!draft) return;
    await saveDraft(OBJECT_DRAFT_KEY, draft);
    router.push(`/demandes/${m.id}/offre?depuis=objet`);
  }

  const detected = useMemo(() => (draft && !draft.reference ? detectReference(draft.title) : null), [draft]);

  if (!draft) return <p className="py-10 text-encre-3">Chargement…</p>;

  return (
    <div className="mx-auto max-w-3xl">
      {step === 'depart' ? (
        <section aria-labelledby="titre-etape">
          <p className="kicker text-encre-3">J’ai un objet</p>
          <h1 id="titre-etape" ref={headingRef} tabIndex={-1} className="mt-2 font-display text-[2.4rem] font-extrabold leading-[1] tracking-[-0.03em] outline-none md:text-[3.25rem]">
            Qui cherche votre objet&nbsp;?
          </h1>
          <p className="mt-3 max-w-xl text-lg text-encre-2">Photographiez-le, ou sa plaque signalétique. Vous pouvez aussi saisir son nom ou sa référence.</p>

          <div className="mt-8 grid gap-3 sm:grid-cols-2">
            <input id="photo-camera" type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => onPhoto(e.target.files)} />
            <label htmlFor="photo-camera" className="group flex min-h-40 cursor-pointer flex-col justify-between rounded-[3px] bg-sapin p-5 text-papier transition-colors hover:bg-sapin-fonce">
              <Icon name="camera" className="size-9" strokeWidth={1.4} />
              <span>
                <span className="block font-display text-2xl font-bold">Prendre une photo</span>
                <span className="mt-1 block text-papier/80">De l’objet ou de son étiquette</span>
              </span>
            </label>
            <button
              type="button"
              onClick={() => go('identifier')}
              className="flex min-h-40 flex-col justify-between rounded-[3px] bg-papier p-5 text-left shadow-[inset_0_0_0_1.5px_var(--color-encre)] transition-colors hover:bg-creme"
            >
              <Icon name="text" className="size-9" strokeWidth={1.4} />
              <span>
                <span className="block font-display text-2xl font-bold">Saisir un nom ou une référence</span>
                <span className="mt-1 block text-encre-2">Ex. « Makita DTW285 »</span>
              </span>
            </button>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
            <input id="photo-galerie" type="file" accept="image/*" className="sr-only" onChange={(e) => onPhoto(e.target.files)} />
            <label htmlFor="photo-galerie" className="inline-flex min-h-11 cursor-pointer items-center gap-2 font-medium underline decoration-1 underline-offset-4">
              <Icon name="image" className="size-5" />
              Choisir une photo dans la galerie
            </label>
          </div>
          {photoError ? (
            <p className="notice notice-error mt-4" role="alert">
              {photoError}
            </p>
          ) : null}
          {draft.title || draft.photo ? (
            <div className="notice mt-6 flex flex-wrap items-center justify-between gap-2">
              <p>Vous aviez commencé avec « {draft.title || 'une photo'} ».</p>
              <div className="flex gap-2">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => go(draft.title ? 'resultats' : 'identifier')}>
                  Reprendre
                </button>
                <button type="button" className="btn-quiet !min-h-9 text-sm" onClick={() => setDraft(emptyDraft(draft.place))}>
                  Recommencer
                </button>
              </div>
            </div>
          ) : null}
          <p className="mt-10 flex items-start gap-2 text-sm text-encre-3">
            <Icon name="lock" className="mt-0.5 size-4 shrink-0" />
            Votre photo reste privée tant que vous ne l’ajoutez pas à une offre. Les données de localisation de l’image sont supprimées.
          </p>
        </section>
      ) : null}

      {step === 'identifier' ? (
        <section aria-labelledby="titre-etape">
          <p className="kicker text-encre-3">J’ai un objet</p>
          <h1 id="titre-etape" ref={headingRef} tabIndex={-1} className="mt-2 font-display text-[2.25rem] font-extrabold leading-[1.02] tracking-[-0.03em] outline-none md:text-[2.75rem]">
            {draft.photo ? 'De quel objet s’agit-il ?' : 'Quel est votre objet ?'}
          </h1>

          <div className={`mt-6 ${draft.photo ? 'grid gap-6 sm:grid-cols-[11rem_1fr]' : ''}`}>
            {draft.photo ? <PhotoThumb photo={draft.photo} onRemove={() => update({ photo: null, recognized: null })} /> : null}
            <div>
              {analysing ? (
                <p className="flex items-center gap-2 text-encre-2" role="status">
                  <span className="size-2 animate-pulse rounded-full bg-sapin" aria-hidden="true" />
                  Lecture de la photo…
                </p>
              ) : null}
              {proposal ? (
                <div className="annonce p-5" role="status">
                  <p className="text-sm text-encre-3">Nous avons reconnu</p>
                  <p className="mt-1 font-display text-2xl font-bold leading-tight">
                    {[proposal.name, proposal.brand].filter(Boolean).join(' · ')}
                  </p>
                  <p className="mt-1 text-encre-2">
                    {proposal.reference ? (
                      <>
                        Référence lue : <strong className="text-encre">{proposal.reference}</strong>
                      </>
                    ) : (
                      'Aucune référence lisible sur la photo.'
                    )}
                    {proposal.confidence !== 'haute' ? ' · à vérifier' : ''}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button type="button" className="btn btn-primary" onClick={acceptProposal}>
                      C’est bien ça
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => {
                        update({ title: [proposal.name, proposal.brand].filter(Boolean).join(' '), brand: proposal.brand ?? '', reference: proposal.reference ?? '' });
                        setProposal(null);
                        setTimeout(() => nameRef.current?.focus(), 50);
                      }}
                    >
                      Corriger
                    </button>
                  </div>
                </div>
              ) : null}

              <form onSubmit={submitIdentify} className={`space-y-6 ${proposal ? 'mt-8' : ''}`} noValidate>
                <div>
                  <label htmlFor="nom-objet" className="field-label">
                    Nom ou référence
                  </label>
                  <input
                    ref={nameRef}
                    id="nom-objet"
                    className="input"
                    value={draft.title}
                    maxLength={90}
                    autoComplete="off"
                    placeholder="Ex. Makita DTW285, ou boulonneuse"
                    aria-invalid={inputError ? true : undefined}
                    onChange={(e) => {
                      const title = e.target.value;
                      update({ title, ...(draft.categoryChosen ? {} : { category: detectCategory(title) }) });
                    }}
                  />
                  {inputError ? (
                    <p className="field-error">{inputError}</p>
                  ) : (
                    <p className="field-help">La référence figure souvent sur une étiquette, sous ou derrière l’appareil.</p>
                  )}
                  {detected ? (
                    <p className="mt-2 text-sm">
                      Référence repérée : <strong>{detected}</strong>{' '}
                      <button type="button" className="link font-semibold text-sapin" onClick={() => update({ reference: detected })}>
                        Utiliser
                      </button>
                    </p>
                  ) : null}
                  {draft.reference ? (
                    <p className="mt-2 flex items-center gap-2 text-sm">
                      Référence : <strong>{draft.reference}</strong>
                      <button type="button" className="text-encre-3 underline" onClick={() => update({ reference: '' })}>
                        retirer
                      </button>
                    </p>
                  ) : null}
                </div>

                <fieldset>
                  <legend className="field-label">Catégorie</legend>
                  <div className="flex flex-wrap gap-2">
                    {CATEGORIES.map((c) => (
                      <label key={c.id} className="choice">
                        <input type="radio" name="cat" checked={draft.category === c.id} onChange={() => update({ category: c.id, categoryChosen: true })} />
                        {c.label}
                      </label>
                    ))}
                  </div>
                </fieldset>

                <div>
                  {draft.place ? (
                    <p className="flex flex-wrap items-center gap-x-2">
                      <span className="text-encre-2">Autour de</span>
                      <strong>{placeLabel(draft.place)}</strong>
                      <button type="button" className="btn-quiet !min-h-9 !px-1 text-sm" onClick={() => update({ place: null })}>
                        Changer
                      </button>
                    </p>
                  ) : (
                    <>
                      <CommuneInput value={null} onChange={(p) => update({ place: p })} label="Votre commune" inputRef={communeRef} />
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
                          {locateMsg ?? 'Pour voir les demandes proches de chez vous.'}
                        </span>
                      </div>
                    </>
                  )}
                </div>

                <button type="submit" className="btn btn-primary w-full sm:w-auto sm:px-8">
                  Voir qui le cherche
                  <Icon name="arrowRight" className="size-5" />
                </button>
              </form>
            </div>
          </div>
        </section>
      ) : null}

      {step === 'resultats' ? (
        <section aria-labelledby="titre-etape">
          <div className="flex items-start gap-4">
            {draft.photo ? (
              <div className="hidden sm:block">
                <PhotoThumb photo={draft.photo} small />
              </div>
            ) : null}
            <div className="min-w-0">
              <p className="kicker text-encre-3">Votre objet</p>
              <p className="mt-1 font-semibold">
                {draft.title || draft.reference}
                {draft.reference && !draft.title.toLowerCase().includes(draft.reference.toLowerCase()) ? ` · ${draft.reference}` : ''}
              </p>
              <button type="button" className="link text-sm text-encre-2" onClick={() => go('identifier')}>
                Modifier
              </button>
            </div>
          </div>

          <h1 id="titre-etape" ref={headingRef} tabIndex={-1} className="mt-6 font-display text-[2.1rem] font-extrabold leading-[1.02] tracking-[-0.03em] outline-none md:text-[2.75rem]" aria-live="polite">
            {searching && !matches
              ? 'Recherche des demandes…'
              : matches && matches.length
                ? `${matches.length} ${matches.length > 1 ? 'personnes cherchent' : 'personne cherche'} cet objet${draft.place ? ' près de chez vous' : ''}`
                : matches
                  ? draft.place
                    ? `Aucune demande à moins de ${draft.radius} km`
                    : 'Personne ne cherche cet objet pour l’instant'
                  : 'Qui cherche votre objet ?'}
          </h1>
          {draft.place ? (
            <p className="mt-2 text-encre-2">
              Autour de {placeLabel(draft.place)} · {draft.radius} km{' '}
              {RADII.filter((r) => r > draft.radius).slice(0, 1).map((r) => (
                <button key={r} type="button" className="link ml-1 font-medium" onClick={() => update({ radius: r })}>
                  Élargir à {r} km
                </button>
              ))}
            </p>
          ) : null}

          {searchError ? (
            <div className="notice notice-warn mt-6" role="alert">
              <p>{searchError}</p>
              <button type="button" className="btn btn-secondary btn-sm mt-3" onClick={() => setAttempt((a) => a + 1)}>
                Réessayer
              </button>
            </div>
          ) : null}

          {matches && matches.length ? (
            <ol className="mt-8 space-y-0 border-t-[1.5px] border-encre">
              {matches.map((m) => (
                <MatchItem key={m.id} m={m} onPropose={() => propose(m)} />
              ))}
            </ol>
          ) : null}

          {matches && matches.length === 0 ? (
            <div className="mt-6">
              <p className="max-w-xl text-encre-2">
                {draft.place ? `Personne ne cherche cet objet autour de ${draft.place.name} pour le moment.` : 'Aucune demande ne correspond pour le moment.'} Rangez-le
                dans votre placard : nous vous préviendrons dès qu’une demande correspondra.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                {draft.place && draft.radius < 100 ? (
                  <button type="button" className="btn btn-primary" onClick={() => update({ radius: RADII.find((r) => r > draft.radius) ?? 100 })}>
                    Élargir à {RADII.find((r) => r > draft.radius)} km
                  </button>
                ) : null}
                <ClosetButton closet={closet} onSave={saveToCloset} primary={!draft.place || draft.radius >= 100} />
              </div>
            </div>
          ) : null}

          {matches && matches.length ? (
            <div className="mt-10 rule pt-6">
              <p className="font-semibold">Aucune demande ne vous convient ?</p>
              <p className="mt-1 text-encre-2">Gardez l’objet dans votre placard privé : vous serez prévenu des prochaines demandes.</p>
              <div className="mt-4">
                <ClosetButton closet={closet} onSave={saveToCloset} />
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      {step === 'placard' ? (
        <section aria-labelledby="titre-etape">
          <p className="kicker text-encre-3">Mon placard privé</p>
          <h1 id="titre-etape" ref={headingRef} tabIndex={-1} className="mt-2 font-display text-[2.25rem] font-extrabold leading-[1.02] tracking-[-0.03em] outline-none">
            Ranger « {draft.title || draft.reference || 'cet objet'} » dans votre placard&nbsp;?
          </h1>
          <p className="mt-3 text-encre-2">Personne d’autre ne le verra. Nous vous préviendrons quand une demande correspondra.</p>
          <div className="mt-6">
            {draft.title || draft.reference ? (
              <ClosetButton closet={closet} onSave={saveToCloset} primary />
            ) : (
              <Link href="/espace/placard/nouveau" className="btn btn-primary">
                Ranger un objet
              </Link>
            )}
          </div>
        </section>
      ) : null}
    </div>
  );
}

function ClosetButton({
  closet,
  onSave,
  primary = false,
}: {
  closet: { state: 'idle' | 'saving' | 'saved'; itemId?: string; error?: string };
  onSave: () => void;
  primary?: boolean;
}) {
  if (closet.state === 'saved') {
    return (
      <div className="notice" role="status">
        <p className="font-semibold">Rangé dans votre placard.</p>
        <p className="mt-1">Nous vous préviendrons dès qu’une demande correspondra. Vous pouvez y ajouter un prix minimum, que vous seul verrez.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href={`/espace/placard/${closet.itemId}`} className="btn btn-secondary btn-sm">
            Définir un prix minimum
          </Link>
          <Link href="/espace/placard" className="btn-quiet !min-h-10 text-sm">
            Voir mon placard
          </Link>
        </div>
      </div>
    );
  }
  return (
    <div>
      <button type="button" className={`btn ${primary ? 'btn-primary' : 'btn-secondary'}`} onClick={onSave} disabled={closet.state === 'saving'}>
        <Icon name="box" className="size-5" />
        {closet.state === 'saving' ? 'Rangement…' : 'Garder dans mon placard'}
      </button>
      {closet.error ? (
        <p className="field-error" role="alert">
          {closet.error}
        </p>
      ) : null}
    </div>
  );
}

function PhotoThumb({ photo, onRemove, small = false }: { photo: PickedPhoto; onRemove?: () => void; small?: boolean }) {
  const url = useMemo(() => URL.createObjectURL(photo.blob), [photo.blob]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return (
    <div className={`relative overflow-hidden rounded-[3px] bg-creme ${small ? 'size-20' : 'aspect-square w-full max-w-44'}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt="Votre photo" className="size-full object-cover" />
      {onRemove ? (
        <button type="button" onClick={onRemove} className="absolute right-1 top-1 inline-flex size-9 items-center justify-center rounded-full bg-encre/80 text-papier" aria-label="Retirer la photo">
          <Icon name="x" className="size-4" />
        </button>
      ) : null}
    </div>
  );
}

function MatchItem({ m, onPropose }: { m: Match; onPropose: () => void }) {
  const parts = explainParts(m.evaluation, m.category);
  const order = (key: string) => (key === 'reference' ? 0 : key === 'distance' ? 1 : 2);
  const sorted = [...parts].sort((a, b) => order(a.key) - order(b.key)).slice(0, 5);
  const toVerify = parts.filter((p) => p.tone === 'check').length;
  return (
    <li className="border-b border-trait py-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="kicker text-encre-3">
            <span className="text-encre">Recherché</span> · {categoryLabel(m.category)} · {formatFreshness(m.created_at)}
          </p>
          <h2 className="mt-1.5 font-display text-[1.5rem] font-bold leading-[1.12]">
            <Link href={`/demandes/${m.id}`} className="hover:underline hover:decoration-1 hover:underline-offset-4">
              {m.title}
            </Link>
          </h2>
          <p className="mt-2 flex items-baseline gap-2">
            <span className="text-sm text-encre-3">Budget</span>
            <span className="font-display text-2xl font-extrabold tabular">{formatBudget(m.budget_cents)}</span>
          </p>
          <p className="mt-2 text-[0.9375rem] leading-relaxed">
            {sorted.map((p, i) => (
              <span key={p.key}>
                {i > 0 ? <span className="text-encre-3"> · </span> : null}
                <span className={p.tone === 'ok' ? 'font-semibold text-sapin' : p.tone === 'check' ? 'font-medium text-ocre' : p.tone === 'warn' ? 'text-brique' : 'text-encre-2'}>
                  {p.label}
                </span>
              </span>
            ))}
          </p>
          <p className="mt-1 text-sm text-encre-3">
            {m.commune_name} ({m.department}) · {m.buyer_name}
            {toVerify ? ` · ${toVerify} point${toVerify > 1 ? 's' : ''} à vérifier avant d’envoyer` : ''}
          </p>
        </div>
        <div className="flex shrink-0 gap-2 sm:flex-col sm:items-stretch">
          <button type="button" className="btn btn-primary flex-1 sm:flex-none" onClick={onPropose}>
            Proposer le mien
          </button>
          <Link href={`/demandes/${m.id}`} className="btn btn-quiet flex-1 sm:flex-none">
            Voir la demande
          </Link>
        </div>
      </div>
    </li>
  );
}
