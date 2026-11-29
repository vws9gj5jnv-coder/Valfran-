import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { OfferComposer, type ComposerItem } from '@/components/offers/OfferComposer';
import { BackLink } from '@/components/ui/BackLink';
import { getPlaceByInsee, getPublicProfile, getRequest, getVisitorPlace } from '@/lib/data/requests';
import { formatRemaining } from '@/lib/format';
import { getServerSupabase, getViewer } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Proposer mon objet' };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function OfferPage({ params, searchParams }: Props) {
  const { id } = await params;
  const sp = await searchParams;
  const r = await getRequest(id);
  if (!r) notFound();
  const viewer = await getViewer();
  if (viewer?.id === r.buyer_id) redirect(`/espace/demandes/${r.id}`);

  const remaining = formatRemaining(r.expires_at);
  if (r.status !== 'open' || remaining.expired) {
    return (
      <div className="container-page max-w-2xl pb-16 pt-10">
        <h1 className="font-display text-3xl font-bold">Cette demande n’accepte plus d’offres</h1>
        <p className="mt-3 text-encre-2">
          {r.status === 'reserved' ? 'Un objet est déjà réservé pour elle.' : r.status === 'fulfilled' ? 'Elle a trouvé son objet.' : 'La recherche est terminée.'} Votre saisie est
          conservée : d’autres personnes cherchent peut-être le même objet.
        </p>
        <Link href={`/explorer?q=${encodeURIComponent(r.title)}`} className="btn btn-primary mt-6">
          Voir les demandes similaires
        </Link>
      </div>
    );
  }

  const supabase = await getServerSupabase();
  if (viewer) {
    const { data: existing } = await supabase
      .from('offers')
      .select('id')
      .eq('request_id', r.id)
      .eq('seller_id', viewer.id)
      .in('status', ['pending', 'on_hold', 'accepted'])
      .maybeSingle();
    if (existing) redirect('/espace/offres');
  }

  let closetItem: ComposerItem | null = null;
  const itemId = typeof sp.objet === 'string' && /^[0-9a-f-]{36}$/i.test(sp.objet) ? sp.objet : null;
  if (viewer && itemId) {
    const { data: item } = await supabase
      .from('items')
      .select('id, title, brand, reference, attributes, condition, min_price_cents, photo_paths, status')
      .eq('id', itemId)
      .maybeSingle();
    if (item && item.status === 'available') {
      const paths: string[] = item.photo_paths ?? [];
      const { data: signed } = paths.length ? await supabase.storage.from('item-photos').createSignedUrls(paths, 3600) : { data: [] };
      closetItem = {
        id: item.id,
        title: item.title,
        brand: item.brand,
        reference: item.reference,
        attributes: item.attributes ?? {},
        condition: item.condition,
        min_price_cents: item.min_price_cents,
        photos: (signed ?? []).flatMap((s) => (s.signedUrl && s.path ? [{ path: s.path, url: s.signedUrl }] : [])),
      };
    }
  }

  const [buyer, sellerPlace] = await Promise.all([
    getPublicProfile(r.buyer_id),
    viewer?.communeInsee ? getPlaceByInsee(viewer.communeInsee) : getVisitorPlace(),
  ]);

  return (
    <div className="container-page pb-16 pt-4 md:pt-6">
      <BackLink fallback={`/demandes/${r.id}`} label="Retour à la demande" />
      <div className="mt-4">
        <OfferComposer
          request={{
            id: r.id,
            title: r.title,
            category: r.category,
            reference: r.reference,
            reference_strict: r.reference_strict,
            brand: r.brand,
            brand_strict: r.brand_strict,
            budget_cents: r.budget_cents,
            commune_name: r.commune_name,
            department: r.department,
            accepted_conditions: r.accepted_conditions,
            criteria: r.criteria ?? [],
            availability: r.availability ?? [],
            availability_note: r.availability_note,
            buyer_name: buyer?.display_name ?? 'l’acheteur',
          }}
          viewerId={viewer && !viewer.suspended ? viewer.id : null}
          sellerPlace={sellerPlace}
          closetItem={closetItem}
          fromObject={sp.depuis === 'objet'}
        />
      </div>
    </div>
  );
}
