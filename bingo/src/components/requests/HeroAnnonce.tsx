import Link from 'next/link';
import { Icon } from '@/components/Icon';
import { categoryLabel } from '@/lib/categories';
import { formatBudget, formatFreshness, formatKm } from '@/lib/format';
import type { RequestSummary } from '@/lib/data/requests';

/** Petite annonce papier contemporaine, posée sur la grande photographie de l'accueil. */
export function HeroAnnonce({ r, className = '' }: { r: RequestSummary | null; className?: string }) {
  if (!r) {
    return (
      <Link href="/chercher" className={`annonce block p-5 sm:p-6 ${className}`}>
        <p className="kicker text-encre-3">Petites annonces à l’envers</p>
        <p className="mt-2 font-display text-2xl font-bold leading-tight">Aucune demande près de chez vous pour l’instant.</p>
        <div className="annonce-tear my-4" />
        <p className="text-encre-2">Dites ce que vous cherchez : les personnes qui l’ont chez elles pourront vous le proposer.</p>
        <p className="mt-4 inline-flex items-center gap-1.5 font-semibold text-sapin">
          Publier la première demande <Icon name="arrowRight" className="size-4" />
        </p>
      </Link>
    );
  }
  return (
    <Link
      href={`/demandes/${r.id}`}
      className={`annonce block p-5 transition-transform duration-300 hover:-translate-y-0.5 sm:p-6 ${className}`}
      aria-label={`Recherché : ${r.title}, ${formatBudget(r.budget_cents)}, à ${r.commune_name}. Voir la demande`}
    >
      <div className="flex items-baseline justify-between gap-3">
        <p className="kicker">
          Recherché <span className="text-encre-3">· {categoryLabel(r.category)}</span>
        </p>
        <p className="text-xs text-encre-3">{formatFreshness(r.created_at)}</p>
      </div>
      <p className="mt-2 font-display text-[1.6rem] font-bold leading-[1.1] tracking-tight sm:text-[1.75rem]">{r.title}</p>
      {r.reference ? <p className="mt-1.5 text-sm text-encre-2">Référence {r.reference}</p> : null}
      <div className="annonce-tear my-4" />
      <p className="text-xs font-medium uppercase tracking-[0.08em] text-encre-3">Budget de l’acheteur</p>
      <p className="mt-0.5 whitespace-nowrap font-display text-[2rem] font-extrabold leading-none tabular tracking-tight">
        {formatBudget(r.budget_cents)}
      </p>
      <p className="mt-3 flex items-center gap-1.5 text-sm text-encre-2">
        <Icon name="pin" className="size-4 shrink-0" />
        <span>
          <span className="font-semibold text-encre">
            {r.commune_name} ({r.department})
          </span>
          {r.distance_km != null ? ` · ${formatKm(r.distance_km)}` : ''}
        </span>
      </p>
      <p className="mt-4 inline-flex items-center gap-1.5 font-semibold text-sapin">
        Voir la demande <Icon name="arrowRight" className="size-4" />
      </p>
    </Link>
  );
}
