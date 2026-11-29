import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { Suspense } from 'react';
import { RequestWizard } from '@/components/request-form/RequestWizard';
import { getPlaceByInsee, getRequest } from '@/lib/data/requests';
import { getViewer } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Modifier ma recherche' };

export default async function EditRequestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const viewer = await getViewer();
  if (!viewer) redirect(`/connexion?suite=/espace/demandes/${id}/modifier`);
  const r = await getRequest(id);
  if (!r || r.buyer_id !== viewer.id) notFound();
  if (r.status !== 'open' && r.status !== 'closed') redirect(`/espace/demandes/${id}`);
  const place = await getPlaceByInsee(r.commune_insee);
  return (
    <div className="container-page pb-16 pt-6 md:pt-10">
      <Suspense fallback={<p className="py-10 text-encre-3">Chargement…</p>}>
        <RequestWizard viewerId={viewer.id} defaultPlace={place} initial={r} />
      </Suspense>
    </div>
  );
}
