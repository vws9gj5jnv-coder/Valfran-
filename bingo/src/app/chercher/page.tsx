import type { Metadata } from 'next';
import { Suspense } from 'react';
import { RequestWizard } from '@/components/request-form/RequestWizard';
import { getVisitorPlace } from '@/lib/data/requests';
import { getViewer } from '@/lib/supabase/server';

export const metadata: Metadata = {
  title: 'Je cherche un objet',
  description: 'Dites ce que vous cherchez, votre budget et votre commune : les personnes qui ont l’objet vous le proposent.',
};

export default async function SearchingPage() {
  const [viewer, place] = await Promise.all([getViewer(), getVisitorPlace()]);
  return (
    <div className="container-page pb-16 pt-6 md:pt-10">
      <Suspense fallback={<p className="py-10 text-encre-3">Chargement…</p>}>
        <RequestWizard viewerId={viewer && !viewer.suspended ? viewer.id : null} defaultPlace={place} />
      </Suspense>
    </div>
  );
}
