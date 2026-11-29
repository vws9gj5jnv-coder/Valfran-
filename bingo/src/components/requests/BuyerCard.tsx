import Link from 'next/link';
import type { PublicProfile } from '@/lib/data/requests';
import { formatMonthYear, plural } from '@/lib/format';

/** Profil public limité : prénom ou pseudo, commune, ancienneté, remises et avis. */
export function BuyerCard({ p, role = 'Acheteur' }: { p: PublicProfile; role?: string }) {
  const rating = p.rating_count ? `${String(p.rating_avg ?? '').replace('.', ',')}/5 · ${plural(p.rating_count, 'avis', 'avis')}` : 'Pas encore d’avis';
  return (
    <Link href={`/membres/${p.id}`} className="flex items-center gap-4 rounded-md py-2 hover:bg-creme/60">
      <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-encre font-display text-lg font-bold text-papier" aria-hidden="true">
        {p.display_name.charAt(0).toUpperCase()}
      </span>
      <span className="min-w-0">
        <span className="block text-sm text-encre-3">{role}</span>
        <span className="block font-semibold">{p.display_name}</span>
        <span className="block text-sm text-encre-2">
          {[p.commune_name, `membre depuis ${formatMonthYear(p.member_since)}`].filter(Boolean).join(' · ')}
        </span>
        <span className="block text-sm text-encre-2">
          {plural(p.deals_count, 'remise effectuée', 'remises effectuées')} · {rating}
        </span>
      </span>
    </Link>
  );
}
