import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ClosetItemForm } from '@/components/closet/ClosetItemForm';
import { SpaceShell } from '@/components/space/SpaceShell';
import { getPlaceByInsee, getVisitorPlace } from '@/lib/data/requests';
import { getViewer } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Ranger un objet' };

export default async function NewClosetItemPage() {
  const viewer = await getViewer();
  if (!viewer) redirect('/connexion?suite=/espace/placard/nouveau');
  const place = (await getPlaceByInsee(viewer.communeInsee)) ?? (await getVisitorPlace());
  return (
    <SpaceShell title="Ranger un objet" intro="Un objet que vous seriez prêt à céder un jour. Il reste privé.">
      <ClosetItemForm viewerId={viewer.id} defaultPlace={place} />
    </SpaceShell>
  );
}
