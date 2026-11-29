'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import { Icon } from '@/components/Icon';
import { CommuneInput } from '@/components/location/CommuneInput';
import { LocateButton } from '@/components/location/LocateButton';
import { Dialog } from '@/components/ui/Dialog';
import { RADIUS_OPTIONS } from '@/lib/categories';
import { toQuery, type ExplorerState } from '@/lib/explorer-query';
import { placeLabel, rememberPlace, type Place } from '@/lib/location';

const SORTS = [
  { id: 'recent', label: 'Plus récentes' },
  { id: 'proche', label: 'Plus proches' },
  { id: 'budget', label: 'Budget le plus élevé' },
  { id: 'pertinence', label: 'Pertinence' },
];

/** Filtres de l'explorateur : l'URL reste la seule source de vérité (partage, retour arrière). */
export function ExplorerFilters({ state, place }: { state: ExplorerState; place: Place | null }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [sheet, setSheet] = useState(false);
  const [draft, setDraft] = useState<ExplorerState>(state);
  const [draftPlace, setDraftPlace] = useState<Place | null>(place);
  const [message, setMessage] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  function go(next: ExplorerState) {
    startTransition(() => router.push(`/explorer${toQuery(next)}`, { scroll: false }));
  }

  function setPlace(p: Place | null) {
    setDraftPlace(p);
    if (p) rememberPlace(p);
    const next = { ...draft, ou: p?.insee ?? '', rayon: p ? draft.rayon || '30' : '' };
    setDraft(next);
    if (!sheet) go(next);
  }

  const activeCount = [state.min, state.max, state.ou, state.tri && state.tri !== 'recent' ? state.tri : ''].filter(Boolean).length;

  const fields = (
    <div className="grid gap-5 md:grid-cols-[minmax(14rem,1.4fr)_9rem_minmax(12rem,1fr)_12rem] md:items-end md:gap-4">
      <div>
        <CommuneInput
          value={draftPlace}
          onChange={setPlace}
          label="Autour de"
          placeholder="Commune ou code postal"
          inputRef={inputRef}
          id="filtre-commune"
        />
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
          <LocateButton
            className="inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-encre-2 hover:text-encre"
            onLocated={setPlace}
            onError={(m) => {
              setMessage(m);
              inputRef.current?.focus();
            }}
          />
          {draftPlace ? (
            <button type="button" className="min-h-9 text-sm text-encre-3 underline underline-offset-2" onClick={() => setPlace(null)}>
              Toute la France
            </button>
          ) : null}
        </div>
        {message ? (
          <p className="mt-1 text-sm text-ocre" role="status">
            {message}
          </p>
        ) : null}
      </div>
      <div>
        <label htmlFor="filtre-rayon" className="field-label">
          Distance
        </label>
        <select
          id="filtre-rayon"
          className="input"
          value={draftPlace ? draft.rayon || '30' : ''}
          disabled={!draftPlace}
          onChange={(e) => {
            const next = { ...draft, rayon: e.target.value };
            setDraft(next);
            if (!sheet) go(next);
          }}
        >
          {!draftPlace ? <option value="">—</option> : null}
          {RADIUS_OPTIONS.map((r) => (
            <option key={r} value={String(r)}>
              {r} km
            </option>
          ))}
        </select>
      </div>
      <fieldset>
        <legend className="field-label">Budget de l’acheteur</legend>
        <div className="flex items-center gap-2">
          <label className="sr-only" htmlFor="filtre-min">
            Budget minimum en euros
          </label>
          <input
            id="filtre-min"
            className="input tabular"
            inputMode="numeric"
            placeholder="Min €"
            value={draft.min}
            onChange={(e) => setDraft({ ...draft, min: e.target.value.replace(/\D/g, '').slice(0, 6) })}
            onBlur={() => !sheet && draft.min !== state.min && go(draft)}
            onKeyDown={(e) => e.key === 'Enter' && !sheet && go(draft)}
          />
          <span className="text-encre-3" aria-hidden="true">
            –
          </span>
          <label className="sr-only" htmlFor="filtre-max">
            Budget maximum en euros
          </label>
          <input
            id="filtre-max"
            className="input tabular"
            inputMode="numeric"
            placeholder="Max €"
            value={draft.max}
            onChange={(e) => setDraft({ ...draft, max: e.target.value.replace(/\D/g, '').slice(0, 6) })}
            onBlur={() => !sheet && draft.max !== state.max && go(draft)}
            onKeyDown={(e) => e.key === 'Enter' && !sheet && go(draft)}
          />
        </div>
      </fieldset>
      <div>
        <label htmlFor="filtre-tri" className="field-label">
          Trier par
        </label>
        <select
          id="filtre-tri"
          className="input"
          value={draft.tri || (draft.q ? 'pertinence' : 'recent')}
          onChange={(e) => {
            const next = { ...draft, tri: e.target.value };
            setDraft(next);
            if (!sheet) go(next);
          }}
        >
          {SORTS.map((s) => (
            <option key={s.id} value={s.id} disabled={s.id === 'proche' && !draftPlace}>
              {s.label}
              {s.id === 'proche' && !draftPlace ? ' (indiquez une commune)' : ''}
            </option>
          ))}
        </select>
      </div>
    </div>
  );

  return (
    <div aria-busy={pending}>
      <div className="hidden md:block">{fields}</div>
      <div className="flex items-center gap-3 md:hidden">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSheet(true)}>
          <Icon name="filter" className="size-5" />
          Filtres{activeCount ? ` (${activeCount})` : ''}
        </button>
        <p className="truncate text-sm text-encre-2">{place ? `Autour de ${placeLabel(place)} · ${state.rayon || 30} km` : 'Toute la France'}</p>
      </div>
      <Dialog open={sheet} onClose={() => setSheet(false)} title="Filtres">
        {fields}
        <div className="mt-6 flex gap-3">
          <button
            type="button"
            className="btn btn-quiet"
            onClick={() => {
              const reset = { ...state, min: '', max: '', ou: '', rayon: '', tri: '' };
              setDraft(reset);
              setDraftPlace(null);
              setSheet(false);
              go(reset);
            }}
          >
            Effacer
          </button>
          <button
            type="button"
            className="btn btn-primary flex-1"
            onClick={() => {
              setSheet(false);
              go(draft);
            }}
          >
            Afficher les demandes
          </button>
        </div>
      </Dialog>
    </div>
  );
}
