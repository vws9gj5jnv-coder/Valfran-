import type { Metadata } from 'next';
import Link from 'next/link';
import { SpaceShell } from '@/components/space/SpaceShell';
import { StatusLine } from '@/components/ui/Status';
import { getMyRequests } from '@/lib/data/member';
import { formatBudget, formatFreshness, formatRemaining } from '@/lib/format';

export const metadata: Metadata = { title: 'Mes demandes' };

export default async function MyRequestsPage() {
  const { requests, offers } = await getMyRequests();
  return (
    <SpaceShell
      title="Mes demandes"
      intro="Ce que vous cherchez, et où en sont les offres."
      action={
        <Link href="/chercher" className="btn btn-primary">
          Publier une recherche
        </Link>
      }
    >
      {requests.length === 0 ? (
        <p className="text-encre-2">Vous n’avez pas encore publié de recherche.</p>
      ) : (
        <ul className="border-t-[1.5px] border-encre">
          {requests.map((r) => {
            const mine = offers.filter((o) => o.request_id === r.id);
            const pending = mine.filter((o) => o.status === 'pending').length;
            const remaining = formatRemaining(r.expires_at);
            const status =
              r.status === 'reserved'
                ? { label: 'Objet réservé', tone: 'ok' as const, next: 'Convenez d’un créneau et confirmez la remise' }
                : r.status === 'fulfilled'
                  ? { label: 'Trouvé', tone: 'done' as const, next: 'Remise effectuée' }
                  : r.status === 'closed'
                    ? { label: 'Close', tone: 'done' as const, next: 'Rouvrez-la si besoin' }
                    : remaining.expired
                      ? { label: 'Terminée', tone: 'warn' as const, next: 'Prolongez-la pour recevoir des offres' }
                      : pending
                        ? { label: `${pending} offre${pending > 1 ? 's' : ''} à comparer`, tone: 'wait' as const, next: 'Acceptez celle qui vous convient' }
                        : { label: 'En ligne', tone: 'neutral' as const, next: `${remaining.label} · aucune offre pour l’instant` };
            return (
              <li key={r.id} className="border-b border-trait">
                <Link href={`/espace/demandes/${r.id}`} className="group block py-5">
                  <p className="text-sm text-encre-3">Publiée {formatFreshness(r.created_at)} · {r.commune_name}</p>
                  <p className="mt-1 font-display text-xl font-bold group-hover:underline group-hover:decoration-1 group-hover:underline-offset-4">{r.title}</p>
                  <p className="mt-1 text-sm text-encre-2">Budget {formatBudget(r.budget_cents)}</p>
                  <div className="mt-2">
                    <StatusLine {...status} />
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </SpaceShell>
  );
}
