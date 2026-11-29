import 'server-only';

import type { RequestCriterion } from '@/lib/categories';
import type { Evaluation } from '@/lib/match';
import { getServerSupabase, getViewer } from '@/lib/supabase/server';

export type OfferRow = {
  id: string;
  request_id: string;
  buyer_id: string;
  seller_id: string;
  item_id: string;
  title: string;
  brand: string | null;
  reference: string | null;
  condition: string;
  price_cents: number;
  message: string | null;
  answers: Record<string, unknown>;
  photo_paths: string[];
  proposed_slots: { start: string; end: string }[];
  distance_km: number | null;
  match: Evaluation | Record<string, never>;
  status: string;
  status_reason: string | null;
  accepted_at: string | null;
  buyer_confirmed_at: string | null;
  seller_confirmed_at: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
  created_at: string;
};

export const OFFER_COLUMNS =
  'id, request_id, buyer_id, seller_id, item_id, title, brand, reference, condition, price_cents, message, answers, photo_paths, proposed_slots, distance_km, match, status, status_reason, accepted_at, buyer_confirmed_at, seller_confirmed_at, completed_at, cancelled_at, created_at';

export type Appointment = {
  id: string;
  offer_id: string;
  proposed_by: string;
  starts_at: string;
  ends_at: string;
  place: string | null;
  status: string;
  created_at: string;
};

export async function signedOfferPhotos(paths: string[]): Promise<Record<string, string>> {
  if (!paths.length) return {};
  const supabase = await getServerSupabase();
  const { data } = await supabase.storage.from('offer-photos').createSignedUrls(paths, 3600);
  const out: Record<string, string> = {};
  for (const s of data ?? []) if (s.path && s.signedUrl) out[s.path] = s.signedUrl;
  return out;
}

export async function profilesByIds(ids: string[]): Promise<Record<string, { id: string; display_name: string; commune_name: string | null }>> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return {};
  const supabase = await getServerSupabase();
  const { data } = await supabase.from('profiles').select('id, display_name, commune_name').in('id', unique);
  return Object.fromEntries((data ?? []).map((p) => [p.id, p]));
}

export type MyRequest = {
  id: string;
  title: string;
  category: string;
  budget_cents: number;
  commune_name: string;
  status: string;
  expires_at: string;
  created_at: string;
  photo_path: string | null;
  criteria: RequestCriterion[];
};

export async function getMyRequests() {
  const viewer = await getViewer();
  if (!viewer) return { requests: [] as MyRequest[], offers: [] as Pick<OfferRow, 'id' | 'request_id' | 'status'>[] };
  const supabase = await getServerSupabase();
  const [{ data: requests }, { data: offers }] = await Promise.all([
    supabase
      .from('requests')
      .select('id, title, category, budget_cents, commune_name, status, expires_at, created_at, photo_path, criteria')
      .eq('buyer_id', viewer.id)
      .neq('status', 'removed')
      .order('created_at', { ascending: false }),
    supabase.from('offers').select('id, request_id, status').eq('buyer_id', viewer.id),
  ]);
  return { requests: (requests ?? []) as MyRequest[], offers: (offers ?? []) as Pick<OfferRow, 'id' | 'request_id' | 'status'>[] };
}

export type ConversationSummary = {
  id: string;
  offer_id: string;
  request_id: string;
  buyer_id: string;
  seller_id: string;
  last_message_at: string;
  unread: boolean;
  other: { id: string; display_name: string } | null;
  offer: { title: string; price_cents: number; status: string } | null;
  request: { title: string } | null;
  last: { body: string; kind: string; sender_id: string | null } | null;
  role: 'buyer' | 'seller';
};

export async function getConversations(): Promise<ConversationSummary[]> {
  const viewer = await getViewer();
  if (!viewer) return [];
  const supabase = await getServerSupabase();
  const { data: convs } = await supabase
    .from('conversations')
    .select('id, offer_id, request_id, buyer_id, seller_id, last_message_at, buyer_last_read_at, seller_last_read_at')
    .order('last_message_at', { ascending: false })
    .limit(100);
  const list = convs ?? [];
  if (!list.length) return [];
  const offerIds = list.map((c) => c.offer_id);
  const requestIds = list.map((c) => c.request_id);
  const [{ data: offers }, { data: requests }, { data: messages }, people] = await Promise.all([
    supabase.from('offers').select('id, title, price_cents, status').in('id', offerIds),
    supabase.from('requests').select('id, title').in('id', requestIds),
    supabase
      .from('messages')
      .select('conversation_id, body, kind, sender_id, created_at')
      .in('conversation_id', list.map((c) => c.id))
      .order('created_at', { ascending: false })
      .limit(400),
    profilesByIds(list.flatMap((c) => [c.buyer_id, c.seller_id])),
  ]);
  const lastBy = new Map<string, { body: string; kind: string; sender_id: string | null; created_at: string }>();
  for (const m of messages ?? []) if (!lastBy.has(m.conversation_id)) lastBy.set(m.conversation_id, m);
  return list.map((c) => {
    const role = c.buyer_id === viewer.id ? 'buyer' : 'seller';
    const readAt = role === 'buyer' ? c.buyer_last_read_at : c.seller_last_read_at;
    const last = lastBy.get(c.id) ?? null;
    const unread = Boolean(last && last.sender_id !== viewer.id && (!readAt || new Date(last.created_at) > new Date(readAt)));
    const otherId = role === 'buyer' ? c.seller_id : c.buyer_id;
    return {
      id: c.id,
      offer_id: c.offer_id,
      request_id: c.request_id,
      buyer_id: c.buyer_id,
      seller_id: c.seller_id,
      last_message_at: c.last_message_at,
      unread,
      other: people[otherId] ?? null,
      offer: (offers ?? []).find((o) => o.id === c.offer_id) ?? null,
      request: (requests ?? []).find((r) => r.id === c.request_id) ?? null,
      last: last ? { body: last.body, kind: last.kind, sender_id: last.sender_id } : null,
      role,
    };
  });
}

/** Prochaines actions du membre, toutes rubriques confondues. */
export type Todo = { key: string; title: string; detail: string; href: string; urgent?: boolean };

export async function getTodos(): Promise<Todo[]> {
  const viewer = await getViewer();
  if (!viewer) return [];
  const supabase = await getServerSupabase();
  const [{ data: offers }, { data: appts }, { data: myReviews }, { data: requests }, { data: matches }] = await Promise.all([
    supabase.from('offers').select('id, request_id, buyer_id, seller_id, title, status, buyer_confirmed_at, seller_confirmed_at, completed_at').or(`buyer_id.eq.${viewer.id},seller_id.eq.${viewer.id}`).in('status', ['pending', 'accepted', 'completed']),
    supabase.from('appointments').select('id, offer_id, proposed_by, starts_at, status').in('status', ['proposed', 'confirmed']),
    supabase.from('reviews').select('offer_id').eq('author_id', viewer.id),
    supabase.from('requests').select('id, title, status, expires_at').eq('buyer_id', viewer.id).eq('status', 'open'),
    supabase.from('closet_matches').select('item_id, request_id, created_at').is('dismissed_at', null).order('created_at', { ascending: false }).limit(5),
  ]);
  const { data: convs } = await supabase.from('conversations').select('id, offer_id');
  const convOf = new Map((convs ?? []).map((c) => [c.offer_id, c.id]));
  const todos: Todo[] = [];
  const reviewed = new Set((myReviews ?? []).map((r) => r.offer_id));

  const pendingByRequest = new Map<string, number>();
  for (const o of offers ?? []) if (o.status === 'pending' && o.buyer_id === viewer.id) pendingByRequest.set(o.request_id, (pendingByRequest.get(o.request_id) ?? 0) + 1);
  for (const r of requests ?? []) {
    const n = pendingByRequest.get(r.id);
    if (n) todos.push({ key: `cmp-${r.id}`, title: `${n} offre${n > 1 ? 's' : ''} à comparer`, detail: r.title, href: `/espace/demandes/${r.id}`, urgent: true });
  }
  for (const o of offers ?? []) {
    const href = convOf.get(o.id) ? `/messages/${convOf.get(o.id)}` : '/espace/offres';
    if (o.status === 'accepted') {
      const mine = o.buyer_id === viewer.id ? o.buyer_confirmed_at : o.seller_confirmed_at;
      const appt = (appts ?? []).filter((a) => a.offer_id === o.id);
      const confirmed = appt.find((a) => a.status === 'confirmed');
      const proposedToMe = appt.find((a) => a.status === 'proposed' && a.proposed_by !== viewer.id);
      if (proposedToMe) todos.push({ key: `slot-${o.id}`, title: 'Répondez au créneau proposé', detail: o.title, href, urgent: true });
      else if (!confirmed) todos.push({ key: `fix-${o.id}`, title: 'Convenez d’un créneau de remise', detail: o.title, href });
      else if (!mine && new Date(confirmed.starts_at).getTime() < Date.now() + 3600_000) todos.push({ key: `hand-${o.id}`, title: 'Confirmez la remise', detail: o.title, href, urgent: true });
      else if (!mine) todos.push({ key: `rdv-${o.id}`, title: 'Rendez-vous de remise prévu', detail: o.title, href });
    }
    if (o.status === 'completed' && !reviewed.has(o.id)) todos.push({ key: `rev-${o.id}`, title: 'Laissez un avis', detail: o.title, href });
  }
  for (const r of requests ?? []) {
    const left = new Date(r.expires_at).getTime() - Date.now();
    if (left < 3 * 86400_000) todos.push({ key: `exp-${r.id}`, title: left <= 0 ? 'Recherche terminée : prolongez-la' : 'Votre recherche se termine bientôt', detail: r.title, href: `/espace/demandes/${r.id}` });
  }
  if (matches?.length) {
    const n = matches.length;
    todos.push({ key: 'closet', title: `${n} demande${n > 1 ? 's correspondent' : ' correspond'} à votre placard`, detail: 'Décidez si vous souhaitez répondre', href: '/espace/placard' });
  }
  return todos;
}
