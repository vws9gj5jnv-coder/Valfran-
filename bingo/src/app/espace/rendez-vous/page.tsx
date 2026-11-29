import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { SpaceShell } from '@/components/space/SpaceShell';
import { profilesByIds, type Appointment } from '@/lib/data/member';
import { formatDateTime, formatTime } from '@/lib/format';
import { requestTime } from '@/lib/clock';
import { getServerSupabase, getViewer } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Rendez-vous' };

const LABEL: Record<string, string> = {
  proposed: 'Proposé, en attente de réponse',
  confirmed: 'Confirmé',
  declined: 'Refusé',
  cancelled: 'Annulé',
  replaced: 'Remplacé',
  done: 'Remise effectuée',
};

export default async function AppointmentsPage() {
  const viewer = await getViewer();
  if (!viewer) redirect('/connexion?suite=/espace/rendez-vous');
  const supabase = await getServerSupabase();
  const { data } = await supabase.from('appointments').select('*').order('starts_at', { ascending: true });
  const appts = ((data ?? []) as Appointment[]).filter((a) => a.status !== 'replaced');
  const offerIds = [...new Set(appts.map((a) => a.offer_id))];
  const [{ data: offers }, { data: convs }] = await Promise.all([
    offerIds.length ? supabase.from('offers').select('id, title, buyer_id, seller_id').in('id', offerIds) : Promise.resolve({ data: [] as { id: string; title: string; buyer_id: string; seller_id: string }[] }),
    offerIds.length ? supabase.from('conversations').select('id, offer_id').in('offer_id', offerIds) : Promise.resolve({ data: [] as { id: string; offer_id: string }[] }),
  ]);
  const offerOf = new Map((offers ?? []).map((o) => [o.id, o]));
  const convOf = new Map((convs ?? []).map((c) => [c.offer_id, c.id]));
  const people = await profilesByIds((offers ?? []).flatMap((o) => [o.buyer_id, o.seller_id]));
  const now = requestTime();
  const upcoming = appts.filter((a) => new Date(a.ends_at).getTime() >= now && ['proposed', 'confirmed'].includes(a.status));
  const past = appts.filter((a) => !upcoming.includes(a)).reverse();

  const row = (a: Appointment) => {
    const o = offerOf.get(a.offer_id);
    const other = o ? people[o.buyer_id === viewer.id ? o.seller_id : o.buyer_id]?.display_name : undefined;
    return (
      <li key={a.id} className="border-b border-trait">
        <Link href={convOf.get(a.offer_id) ? `/messages/${convOf.get(a.offer_id)}` : '/messages'} className="group block py-4">
          <p className="font-semibold">
            {formatDateTime(a.starts_at)} – {formatTime(a.ends_at)}
          </p>
          <p className="text-sm text-encre-2">
            {o?.title} · avec {other ?? 'un membre'}
            {a.place ? ` · ${a.place}` : ''}
          </p>
          <p className={`mt-1 text-sm font-medium ${a.status === 'confirmed' ? 'text-sapin' : a.status === 'proposed' ? 'text-ocre' : 'text-encre-3'}`}>{LABEL[a.status]}</p>
        </Link>
      </li>
    );
  };

  return (
    <SpaceShell title="Rendez-vous" intro="Vos remises en main propre, à venir et passées.">
      {upcoming.length ? <ul className="border-t-[1.5px] border-encre">{upcoming.map(row)}</ul> : <p className="text-encre-2">Aucun rendez-vous à venir.</p>}
      {past.length ? (
        <section className="mt-12">
          <h2 className="kicker text-encre-3">Historique</h2>
          <ul className="mt-3 border-t border-trait">{past.map(row)}</ul>
        </section>
      ) : null}
    </SpaceShell>
  );
}
