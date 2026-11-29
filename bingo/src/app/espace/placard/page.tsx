import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Icon } from '@/components/Icon';
import { SpaceShell } from '@/components/space/SpaceShell';
import { conditionLabel } from '@/lib/categories';
import { formatEuros } from '@/lib/format';
import { getServerSupabase, getViewer } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Mon placard' };

export default async function ClosetPage() {
  const viewer = await getViewer();
  if (!viewer) redirect('/connexion?suite=/espace/placard');
  const supabase = await getServerSupabase();
  const [{ data: items }, { data: matches }] = await Promise.all([
    supabase.from('items').select('id, title, reference, condition, min_price_cents, photo_paths, status, alerts_enabled, in_closet').eq('in_closet', true).order('created_at', { ascending: false }),
    supabase.from('closet_matches').select('item_id').is('dismissed_at', null),
  ]);
  const list = items ?? [];
  const firstPaths = list.map((i) => i.photo_paths?.[0]).filter(Boolean) as string[];
  const { data: signed } = firstPaths.length ? await supabase.storage.from('item-photos').createSignedUrls(firstPaths, 3600) : { data: [] };
  const urlOf = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
  const count = new Map<string, number>();
  for (const m of matches ?? []) count.set(m.item_id, (count.get(m.item_id) ?? 0) + 1);

  return (
    <SpaceShell
      title="Mon placard"
      intro={
        <span className="inline-flex items-center gap-2">
          <Icon name="lock" className="size-4" />
          Privé : personne d’autre ne voit ces objets, leurs photos ni vos prix minimum.
        </span>
      }
      action={
        <Link href="/espace/placard/nouveau" className="btn btn-primary">
          <Icon name="plus" className="size-5" />
          Ranger un objet
        </Link>
      }
    >
      {list.length === 0 ? (
        <div className="max-w-xl">
          <p className="text-encre-2">Votre placard est vide. Rangez-y ce que vous seriez prêt à céder un jour : nous vous préviendrons quand quelqu’un le cherchera.</p>
        </div>
      ) : (
        <ul className="grid gap-x-8 gap-y-2 md:grid-cols-2">
          {list.map((i) => {
            const n = count.get(i.id) ?? 0;
            const url = i.photo_paths?.[0] ? urlOf.get(i.photo_paths[0]) : null;
            return (
              <li key={i.id} className="border-b border-trait">
                <Link href={`/espace/placard/${i.id}`} className="group flex gap-4 py-4">
                  <span className="size-20 shrink-0 overflow-hidden rounded-[2px] bg-creme">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {url ? <img src={url} alt="" className="size-full object-cover" /> : <Icon name="box" className="m-6 size-8 text-encre-3" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block font-display text-lg font-bold leading-tight group-hover:underline group-hover:decoration-1 group-hover:underline-offset-4">{i.title}</span>
                    <span className="block text-sm text-encre-2">
                      {[i.reference, conditionLabel(i.condition), i.min_price_cents != null ? `minimum ${formatEuros(i.min_price_cents)}` : null].filter(Boolean).join(' · ')}
                    </span>
                    <span className={`mt-1 block text-sm font-semibold ${n ? 'text-sapin' : 'text-encre-3'}`}>
                      {i.status === 'reserved' ? 'Réservé pour une remise' : n ? `${n} demande${n > 1 ? 's correspondent' : ' correspond'}` : i.alerts_enabled ? 'Alertes activées' : 'Alertes désactivées'}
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
