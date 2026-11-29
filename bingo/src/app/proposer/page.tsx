import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SellerFlow } from '@/components/seller/SellerFlow';
import { getVisitorPlace } from '@/lib/data/requests';
import { getViewer } from '@/lib/supabase/server';
import { visionEnabled } from '@/lib/vision';

export const metadata: Metadata = {
  title: 'J’ai un objet',
  description: 'Photographiez la référence de votre objet et découvrez qui le cherche près de chez vous.',
};

export default async function SellerPage() {
  const [viewer, place] = await Promise.all([getViewer(), getVisitorPlace()]);
  return (
    <div className="container-page pb-16 pt-6 md:pt-10">
      <Suspense fallback={<p className="py-10 text-encre-3">Chargement…</p>}>
        <SellerFlow viewerId={viewer && !viewer.suspended ? viewer.id : null} defaultPlace={place} recognitionEnabled={visionEnabled()} />
      </Suspense>
    </div>
  );
}
