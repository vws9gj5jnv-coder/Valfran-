import type { Metadata } from 'next';
import Link from 'next/link';
import { SpaceShell } from '@/components/space/SpaceShell';
import { offerStatus } from '@/components/ui/Status';
import { getConversations } from '@/lib/data/member';
import { formatEuros, formatFreshness } from '@/lib/format';

export const metadata: Metadata = { title: 'Messages' };

export default async function MessagesPage() {
  const conversations = await getConversations();
  return (
    <SpaceShell title="Messages" intro="Une conversation par offre. L’adresse précise ne se partage qu’ici, en privé.">
      {conversations.length === 0 ? (
        <div className="max-w-xl">
          <p className="text-encre-2">Aucune conversation pour l’instant. Elles s’ouvrent dès qu’une offre est envoyée.</p>
          <Link href="/proposer" className="btn btn-primary mt-5">
            J’ai un objet
          </Link>
        </div>
      ) : (
        <ul className="border-t-[1.5px] border-encre">
          {conversations.map((c) => {
            const st = c.offer ? offerStatus(c.offer.status, c.role) : null;
            const preview = c.last ? (c.last.kind === 'address' ? 'Adresse partagée en privé' : c.last.body) : '';
            return (
              <li key={c.id} className="border-b border-trait">
                <Link href={`/messages/${c.id}`} className="group flex gap-4 py-4">
                  <span className="relative inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-encre font-display font-bold text-papier" aria-hidden="true">
                    {(c.other?.display_name ?? '?').charAt(0).toUpperCase()}
                    {c.unread ? <span className="absolute -right-0.5 -top-0.5 size-3 rounded-full bg-sapin ring-2 ring-ivoire" /> : null}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-3">
                      <span className={`truncate ${c.unread ? 'font-bold' : 'font-semibold'}`}>
                        {c.other?.display_name ?? 'Membre'}
                        <span className="font-normal text-encre-3"> · {c.role === 'buyer' ? 'vous propose' : 'votre offre'}</span>
                      </span>
                      <span className="shrink-0 text-xs text-encre-3">{formatFreshness(c.last_message_at)}</span>
                    </span>
                    <span className="block truncate text-sm text-encre-2">
                      {c.offer?.title} · {c.offer ? formatEuros(c.offer.price_cents) : ''} {st ? `· ${st.label}` : ''}
                    </span>
                    <span className={`block truncate text-sm ${c.unread ? 'text-encre' : 'text-encre-3'}`}>
                      {c.unread ? <span className="sr-only">Non lu : </span> : null}
                      {preview}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </SpaceShell>
  );
}
