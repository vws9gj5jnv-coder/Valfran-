import Link from 'next/link';
import { categoryLabel } from '@/lib/categories';
import type { RequestSummary } from '@/lib/data/requests';
import { publicPhotoUrl } from '@/lib/env';
import { formatBudget, formatFreshness, formatKm } from '@/lib/format';

/**
 * Une demande présentée comme une petite annonce : l'objet RECHERCHÉ, le budget de l'acheteur,
 * la commune et la fraîcheur. Une photo fournie par l'acheteur porte « Photo de référence ».
 */
export function RequestEntry({ r, showDistance = true, headingLevel = 3 }: { r: RequestSummary; showDistance?: boolean; headingLevel?: 2 | 3 }) {
  const photo = publicPhotoUrl(r.photo_path);
  const H = headingLevel === 2 ? 'h2' : 'h3';
  const meta = [
    `${r.commune_name}${r.department ? ` (${r.department})` : ''}`,
    showDistance && r.distance_km != null ? formatKm(r.distance_km) : null,
    formatFreshness(r.created_at),
  ].filter(Boolean);
  return (
    <article className="group break-inside-avoid border-b border-trait py-5 first:pt-0">
      <Link href={`/demandes/${r.id}`} className="block rounded-sm focus-visible:outline-offset-4">
        {photo ? (
          <div className="relative mb-4 overflow-hidden rounded-[2px] bg-creme">
            {/* Photo envoyée par l'acheteur : non optimisée par Next pour rester une copie fidèle. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo} alt={`Photo de référence pour : ${r.title}`} loading="lazy" className="aspect-[4/3] w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]" />
            <span className="photo-tag">Photo de référence</span>
          </div>
        ) : null}
        <p className="kicker text-encre-3">
          <span className="text-encre">Recherché</span> · {categoryLabel(r.category)}
        </p>
        <H className="mt-1.5 font-display text-[1.375rem] font-bold leading-[1.15] text-encre group-hover:underline group-hover:decoration-1 group-hover:underline-offset-4">
          {r.title}
        </H>
        {r.reference ? <p className="mt-1 text-sm text-encre-2">Réf. {r.reference}</p> : null}
        <p className="mt-3 flex items-baseline gap-2">
          <span className="text-sm text-encre-3">Budget</span>
          <span className="font-display text-2xl font-extrabold tabular tracking-tight">{formatBudget(r.budget_cents)}</span>
        </p>
        <p className="mt-1 text-sm text-encre-2">{meta.join(' · ')}</p>
      </Link>
    </article>
  );
}
