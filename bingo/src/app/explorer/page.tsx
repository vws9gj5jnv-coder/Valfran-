import type { Metadata } from 'next';
import Link from 'next/link';
import { Icon } from '@/components/Icon';
import { ExplorerFilters } from '@/components/explorer/ExplorerFilters';
import { toQuery, type ExplorerState } from '@/lib/explorer-query';
import { RequestEntry } from '@/components/requests/RequestEntry';
import { CATEGORIES, isCategory, RADIUS_OPTIONS } from '@/lib/categories';
import { getPlaceByInsee, getVisitorPlace, searchRequests } from '@/lib/data/requests';
import { plural } from '@/lib/format';

export const metadata: Metadata = {
  title: 'Explorer les demandes',
  description: 'Tous les objets recherchés près de chez vous : outillage, musique, vêtements, photo, maison.',
};

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const PAGE = 24;

function one(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v)?.trim() ?? '';
}

export default async function ExplorerPage({ searchParams }: Props) {
  const sp = await searchParams;
  const state: ExplorerState = {
    q: one(sp.q).slice(0, 80),
    cat: isCategory(one(sp.cat)) ? one(sp.cat) : '',
    min: /^\d{1,6}$/.test(one(sp.min)) ? one(sp.min) : '',
    max: /^\d{1,6}$/.test(one(sp.max)) ? one(sp.max) : '',
    ou: /^[0-9AB]{5}$/i.test(one(sp.ou)) ? one(sp.ou) : '',
    rayon: /^\d{1,4}$/.test(one(sp.rayon)) ? one(sp.rayon) : '',
    tri: ['recent', 'proche', 'budget', 'pertinence'].includes(one(sp.tri)) ? one(sp.tri) : '',
  };
  const n = Math.min(Math.max(Number(one(sp.n)) || PAGE, PAGE), 96);

  const filterPlace = state.ou ? await getPlaceByInsee(state.ou) : null;
  const visitorPlace = filterPlace ? null : await getVisitorPlace();
  const distancePlace = filterPlace ?? visitorPlace;
  const radius = filterPlace ? Number(state.rayon) || 30 : null;
  const sort = (state.tri || (state.q ? 'pertinence' : 'recent')) as 'recent' | 'proche' | 'budget' | 'pertinence';

  const { items, total, error } = await searchRequests({
    q: state.q,
    category: state.cat || null,
    budgetMin: state.min ? Number(state.min) * 100 : null,
    budgetMax: state.max ? Number(state.max) * 100 : null,
    place: distancePlace,
    radiusKm: radius,
    sort: sort === 'proche' && !distancePlace ? 'recent' : sort,
    limit: n,
  });

  const nextRadius = radius ? RADIUS_OPTIONS.find((r) => r > radius) : undefined;
  const hasFilters = Boolean(state.q || state.cat || state.min || state.max || state.ou);

  return (
    <div className="container-page pt-6 md:pt-10">
      <h1 className="font-display text-[2.25rem] font-extrabold leading-none tracking-[-0.03em] md:text-[3rem]">Explorer les demandes</h1>
      <p className="mt-2 text-encre-2">Chaque annonce décrit un objet recherché et le budget de la personne qui le cherche.</p>

      <form action="/explorer" method="get" role="search" className="mt-6 flex gap-2">
        {Object.entries({ ...state, q: undefined }).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
        <label htmlFor="recherche" className="sr-only">
          Rechercher un objet ou une référence
        </label>
        <div className="relative flex-1">
          <Icon name="search" className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-encre-3" />
          <input id="recherche" name="q" type="search" defaultValue={state.q} placeholder="Un objet, une marque ou une référence (ex. DTW285)" className="input h-12 pl-11" enterKeyHint="search" />
        </div>
        <button type="submit" className="btn btn-primary shrink-0">
          Rechercher
        </button>
      </form>

      <nav aria-label="Catégories" className="scrollbar-none -mx-4 mt-5 overflow-x-auto px-4 md:mx-0 md:px-0">
        <ul className="flex min-w-max gap-2">
          {[{ id: '', label: 'Toutes' }, ...CATEGORIES].map((c) => {
            const active = state.cat === c.id;
            return (
              <li key={c.id || 'toutes'}>
                <Link href={`/explorer${toQuery({ ...state, cat: c.id })}`} scroll={false} aria-current={active ? 'page' : undefined} className="choice" aria-pressed={active}>
                  {c.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="mt-5 border-b-[1.5px] border-encre pb-5">
        <ExplorerFilters key={JSON.stringify(state)} state={state} place={filterPlace} />
      </div>

      <div className="mt-5 flex flex-wrap items-baseline justify-between gap-2" aria-live="polite">
        <p className="font-medium">
          {error
            ? 'La recherche est momentanément indisponible.'
            : total
              ? `${plural(total, 'demande', 'demandes')}${filterPlace ? ` à moins de ${radius} km de ${filterPlace.name}` : ''}`
              : null}
        </p>
        {hasFilters ? (
          <Link href="/explorer" className="link text-sm text-encre-2">
            Effacer la recherche
          </Link>
        ) : null}
      </div>

      {!error && items.length === 0 ? (
        <div className="mt-6 max-w-xl">
          <p className="font-display text-2xl font-bold">
            {filterPlace ? `Aucune demande à moins de ${radius} km` : 'Aucune demande ne correspond'}
          </p>
          <p className="mt-2 text-encre-2">
            {filterPlace
              ? `Personne ne cherche cela autour de ${filterPlace.name} pour le moment.`
              : 'Essayez un autre mot, une référence plus courte ou une autre catégorie.'}
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            {filterPlace && nextRadius ? (
              <Link href={`/explorer${toQuery({ ...state, rayon: String(nextRadius) })}`} className="btn btn-primary">
                Élargir à {nextRadius} km
              </Link>
            ) : null}
            {filterPlace ? (
              <Link href={`/explorer${toQuery({ ...state, ou: '', rayon: '' })}`} className="btn btn-secondary">
                Toute la France
              </Link>
            ) : null}
            <Link href="/chercher" className="btn-quiet">
              Publier ce que je cherche
            </Link>
          </div>
        </div>
      ) : null}

      {items.length ? (
        <div className="mt-6 columns-1 gap-10 md:columns-2 xl:columns-3 [column-rule:1px_solid_var(--color-trait)]">
          {items.map((r) => (
            <RequestEntry key={r.id} r={r} showDistance={Boolean(distancePlace)} />
          ))}
        </div>
      ) : null}

      {items.length < total ? (
        <div className="mt-8 flex justify-center">
          <Link href={`/explorer${toQuery({ ...state, n: String(n + PAGE) })}`} scroll={false} className="btn btn-secondary">
            Voir plus de demandes
          </Link>
        </div>
      ) : null}
    </div>
  );
}
