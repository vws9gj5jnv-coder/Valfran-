import 'server-only';
import { getServerSupabase, getViewer } from '@/lib/supabase/server';

export type Counters = { notifications: number; messages: number };

export async function getCounters(): Promise<Counters | null> {
  const viewer = await getViewer();
  if (!viewer) return null;
  const supabase = await getServerSupabase();
  const { data } = await supabase.rpc('my_counters');
  const row = Array.isArray(data) ? data[0] : data;
  return { notifications: row?.notifications ?? 0, messages: row?.unread_conversations ?? 0 };
}
