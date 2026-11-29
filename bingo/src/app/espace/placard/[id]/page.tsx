import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { deleteItem, dismissMatch, setItemArchived } from '@/app/actions';
import { ClosetItemForm, type ClosetItemInitial } from '@/components/closet/ClosetItemForm';
import { SpaceShell } from '@/components/space/SpaceShell';
import { ActionButton } from '@/components/ui/ActionButton';
import { categoryLabel, conditionLabel, type CategoryId } from '@/lib/categories';
import { getPlaceByInsee } from '@/lib/data/requests';
import { formatBudget, formatEuros, formatFreshness } from '@/lib/format';
import { explainParts, type Evaluation } from '@/lib/match';
import { getServerSupabase, getViewer } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Objet du placard' };

type MatchRow = { id: string; title: string; category: string; budget_cents: number; commune_name: string; department: string; created_at: string; buyer_name: string; evaluation: Evaluation };

export default async function ClosetItemPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const viewer = await getViewer();
  if (!viewer) redirect(`/connexion?suite=/espace/placard/${id}`);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await getServerSupabase();
  const { data: item } = await supabase
    .from('items')
    .select('id, title, brand, reference, category, attributes, condition, description, min_price_cents, alerts_enabled, photo_paths, status, commune_insee, lat, lon, in_closet')
    .eq('id', id)
    .maybeSingle();
  if (!item) notFound();

  const paths: string[] = item.photo_paths ?? [];
  const { data: signed } = paths.length ? await supabase.storage.from('item-photos').createSignedUrls(paths, 3600) : { data: [] };
  const photos = (signed ?? []).flatMap((s) => (s.signedUrl && s.path ? [{ path: s.path, url: s.signedUrl }] : []));

  const [{ data: live }, { data: dismissed }, place] = await Promise.all([
    supabase.rpc('match_requests', {
      p_title: item.title,
      p_reference: item.reference,
      p_brand: item.brand,
      p_category: item.category,
      p_attributes: item.attributes ?? {},
      p_condition: item.condition,
      p_lat: item.lat,
      p_lon: item.lon,
      p_radius_km: 50,
      p_limit: 20,
    }),
    supabase.from('closet_matches').select('request_id').eq('item_id', id).not('dismissed_at', 'is', null),
    getPlaceByInsee(item.commune_insee),
  ]);
  const hidden = new Set((dismissed ?? []).map((d) => d.request_id));
  const matches = ((live ?? []) as MatchRow[]).filter((m) => !hidden.has(m.id));
  const initial: ClosetItemInitial = {
    id: item.id,
    title: item.title,
    brand: item.brand,
    reference: item.reference,
    category: item.category as CategoryId | null,
    attributes: item.attributes ?? {},
    condition: item.condition,
    description: item.description,
    min_price_cents: item.min_price_cents,
    alerts_enabled: item.alerts_enabled,
    photos,
  };

  return (
    <SpaceShell
      title={item.title}
      intro={[categoryLabel(item.category), item.reference, conditionLabel(item.condition), item.min_price_cents != null ? `minimum confidentiel ${formatEuros(item.min_price_cents)}` : null].filter(Boolean).join(' · ')}
    >
      {sp.ajoute ? <p className="notice mb-6">Rangé dans votre placard. Nous vous préviendrons dès qu’une nouvelle demande correspondra.</p> : null}
      {sp.modifie ? <p className="notice mb-6">Modifications enregistrées. Les correspondances ont été recalculées.</p> : null}

      <section aria-labelledby="correspondances">
        <h2 id="correspondances" className="border-b-[1.5px] border-encre pb-3 font-display text-2xl font-bold">
          {matches.length ? `${matches.length} demande${matches.length > 1 ? 's' : ''} à moins de 50 km` : 'Aucune demande à moins de 50 km'}
        </h2>
        {item.status !== 'available' ? (
          <p className="mt-4 text-encre-2">{item.status === 'reserved' ? 'Cet objet est réservé pour une remise en cours.' : item.status === 'sold' ? 'Cet objet a été remis.' : 'Cet objet est archivé.'}</p>
        ) : matches.length === 0 ? (
          <p className="mt-4 text-encre-2">Rien pour l’instant. {item.alerts_enabled ? 'Nous vous préviendrons dès qu’une demande correspondra.' : 'Activez les alertes pour être prévenu.'}</p>
        ) : (
          <ul>
            {matches.map((m) => {
              const parts = explainParts(m.evaluation, m.category).slice(0, 4);
              const belowMin = item.min_price_cents != null && m.budget_cents < item.min_price_cents;
              return (
                <li key={m.id} className="flex flex-col gap-3 border-b border-trait py-5 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-sm text-encre-3">
                      {m.buyer_name} · {m.commune_name} ({m.department}) · {formatFreshness(m.created_at)}
                    </p>
                    <Link href={`/demandes/${m.id}`} className="mt-1 block font-display text-xl font-bold hover:underline hover:decoration-1 hover:underline-offset-4">
                      {m.title}
                    </Link>
                    <p className="mt-1 text-sm">
                      Budget <strong>{formatBudget(m.budget_cents)}</strong>
                      {belowMin ? <span className="text-ocre"> · sous votre prix minimum</span> : null}
                    </p>
                    <p className="mt-1 text-sm text-encre-2">{parts.map((p) => p.label).join(' · ')}</p>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2 sm:flex-col">
                    <Link href={`/demandes/${m.id}/offre?objet=${item.id}`} className="btn btn-primary btn-sm">
                      Répondre
                    </Link>
                    <ActionButton action={dismissMatch.bind(null, item.id, m.id)} className="btn btn-quiet btn-sm">
                      Écarter
                    </ActionButton>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <details className="mt-12 group" open={Boolean(sp.modifier)}>
        <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 font-display text-xl font-bold">
          Modifier l’objet
          <span className="text-sm font-normal text-encre-3 group-open:hidden">(photos, prix minimum, alertes…)</span>
        </summary>
        <div className="mt-6">
          <ClosetItemForm viewerId={viewer.id} defaultPlace={place} initial={initial} />
        </div>
      </details>

      <div className="mt-12 flex flex-wrap gap-4 rule pt-6">
        {item.status === 'available' ? (
          <ActionButton action={setItemArchived.bind(null, item.id, true)} className="btn btn-quiet">
            Archiver (ne plus être alerté)
          </ActionButton>
        ) : item.status === 'archived' ? (
          <ActionButton action={setItemArchived.bind(null, item.id, false)} className="btn btn-secondary btn-sm">
            Remettre dans mon placard
          </ActionButton>
        ) : null}
        {item.status !== 'reserved' ? (
          <ActionButton action={deleteItem.bind(null, item.id)} redirectTo="/espace/placard" className="btn btn-quiet text-brique" confirmLabel="Supprimer" confirmText="Supprimer définitivement cet objet et ses photos ?">
            Supprimer
          </ActionButton>
        ) : null}
      </div>
    </SpaceShell>
  );
}
