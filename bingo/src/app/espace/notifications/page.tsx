import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { markNotificationsRead } from '@/app/actions';
import { NotifyPrefs } from '@/components/space/NotifyPrefs';
import { SpaceShell } from '@/components/space/SpaceShell';
import { ActionButton } from '@/components/ui/ActionButton';
import { formatFreshness } from '@/lib/format';
import { getServerSupabase, getViewer } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Notifications' };

type Notification = { id: string; type: string; title: string; body: string | null; link: string | null; count: number; read_at: string | null; updated_at: string };

export default async function NotificationsPage() {
  const viewer = await getViewer();
  if (!viewer) redirect('/connexion?suite=/espace/notifications');
  const supabase = await getServerSupabase();
  const [{ data }, { data: settings }] = await Promise.all([
    supabase.from('notifications').select('id, type, title, body, link, count, read_at, updated_at').order('updated_at', { ascending: false }).limit(60),
    supabase.from('member_settings').select('notify').eq('user_id', viewer.id).maybeSingle(),
  ]);
  const items = (data ?? []) as Notification[];
  const unread = items.filter((n) => !n.read_at).length;
  return (
    <SpaceShell
      title="Notifications"
      intro={unread ? `${unread} non lue${unread > 1 ? 's' : ''}. Les notifications sur un même sujet sont regroupées.` : 'Tout est lu.'}
      action={unread ? <ActionButton action={markNotificationsRead.bind(null, undefined)}>Tout marquer comme lu</ActionButton> : null}
    >
      {items.length === 0 ? (
        <p className="text-encre-2">Aucune notification pour l’instant.</p>
      ) : (
        <ul className="border-t-[1.5px] border-encre">
          {items.map((n) => (
            <li key={n.id} className="border-b border-trait">
              <Link href={n.link ?? '/espace'} className="group flex gap-3 py-4">
                <span className={`mt-2 size-2.5 shrink-0 rounded-full ${n.read_at ? 'bg-transparent' : 'bg-sapin'}`} aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className={`block ${n.read_at ? 'font-medium text-encre-2' : 'font-semibold'}`}>
                    {!n.read_at ? <span className="sr-only">Non lue : </span> : null}
                    {n.title}
                  </span>
                  {n.body ? <span className="block truncate text-sm text-encre-2">{n.body}</span> : null}
                  <span className="block text-xs text-encre-3">{formatFreshness(n.updated_at)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-14 max-w-2xl">
        <NotifyPrefs initial={(settings?.notify as Record<string, boolean>) ?? {}} />
      </div>
    </SpaceShell>
  );
}
