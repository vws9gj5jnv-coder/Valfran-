'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { frenchError } from '@/lib/errors';
import { getServerSupabase } from '@/lib/supabase/server';

export type ActionResult = { ok: true; message?: string; value?: string } | { ok: false; error: string };

const UUID = /^[0-9a-f-]{36}$/i;

async function rpc(fn: string, args: Record<string, unknown>, paths: string[] = []): Promise<ActionResult> {
  const supabase = await getServerSupabase();
  const { data, error } = await supabase.rpc(fn, args);
  if (error) return { ok: false, error: frenchError(error) };
  for (const p of ['/espace', '/messages', ...paths]) revalidatePath(p, 'layout');
  return { ok: true, value: typeof data === 'string' ? data : undefined };
}

function check(...ids: (string | null | undefined)[]): ActionResult | null {
  return ids.every((id) => id && UUID.test(id)) ? null : { ok: false, error: 'Requête invalide.' };
}

// ── Offres ───────────────────────────────────────────────────────────

export async function acceptOffer(offerId: string, slotIndex: number | null = null): Promise<ActionResult> {
  return check(offerId) ?? rpc('accept_offer', { p_offer_id: offerId, p_slot_index: slotIndex });
}

export async function declineOffer(offerId: string, reason: string | null = null): Promise<ActionResult> {
  return check(offerId) ?? rpc('decline_offer', { p_offer_id: offerId, p_reason: reason });
}

export async function withdrawOffer(offerId: string): Promise<ActionResult> {
  return check(offerId) ?? rpc('withdraw_offer', { p_offer_id: offerId });
}

export async function cancelDeal(offerId: string, reason: string | null = null): Promise<ActionResult> {
  return check(offerId) ?? rpc('cancel_deal', { p_offer_id: offerId, p_reason: reason });
}

export async function confirmHandover(offerId: string): Promise<ActionResult> {
  const r = check(offerId) ?? (await rpc('confirm_handover', { p_offer_id: offerId }));
  if (r.ok && r.value === 'completed') return { ok: true, value: 'completed', message: 'Remise confirmée. Merci !' };
  if (r.ok) return { ok: true, value: 'waiting', message: 'C’est noté. En attente de la confirmation de l’autre participant.' };
  return r;
}

export async function leaveReview(offerId: string, rating: number, comment: string): Promise<ActionResult> {
  return check(offerId) ?? rpc('leave_review', { p_offer_id: offerId, p_rating: rating, p_comment: comment || null });
}

// ── Créneaux ─────────────────────────────────────────────────────────

export async function proposeSlot(offerId: string, startsAt: string, endsAt: string, place: string): Promise<ActionResult> {
  if (check(offerId)) return { ok: false, error: 'Requête invalide.' };
  const s = new Date(startsAt);
  const e = new Date(endsAt);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return { ok: false, error: 'Indiquez un jour et des heures valides.' };
  return rpc('propose_slot', { p_offer_id: offerId, p_starts_at: s.toISOString(), p_ends_at: e.toISOString(), p_place: place || null });
}

export async function respondSlot(appointmentId: string, accept: boolean): Promise<ActionResult> {
  return check(appointmentId) ?? rpc('respond_slot', { p_appointment_id: appointmentId, p_accept: accept });
}

export async function cancelAppointment(appointmentId: string): Promise<ActionResult> {
  return check(appointmentId) ?? rpc('cancel_appointment', { p_appointment_id: appointmentId });
}

// ── Messagerie ───────────────────────────────────────────────────────

export async function sendMessage(conversationId: string, body: string, kind: 'text' | 'address' = 'text'): Promise<ActionResult> {
  if (check(conversationId)) return { ok: false, error: 'Requête invalide.' };
  return rpc('send_message', { p_conversation_id: conversationId, p_body: body, p_kind: kind }, [`/messages/${conversationId}`]);
}

export async function markConversationRead(conversationId: string): Promise<void> {
  if (check(conversationId)) return;
  const supabase = await getServerSupabase();
  await supabase.rpc('mark_conversation_read', { p_conversation_id: conversationId });
}

// ── Demandes ─────────────────────────────────────────────────────────

export async function extendRequest(requestId: string, days = 30): Promise<ActionResult> {
  if (check(requestId)) return { ok: false, error: 'Requête invalide.' };
  const supabase = await getServerSupabase();
  const { data: r } = await supabase.from('requests').select('expires_at, status').eq('id', requestId).maybeSingle();
  if (!r) return { ok: false, error: 'Demande introuvable.' };
  const base = Math.max(Date.now(), new Date(r.expires_at).getTime());
  const target = Math.min(base + days * 86400000, Date.now() + 90 * 86400000);
  const { error } = await supabase
    .from('requests')
    .update({ expires_at: new Date(target).toISOString(), ...(r.status === 'closed' ? { status: 'open' } : {}) })
    .eq('id', requestId);
  if (error) return { ok: false, error: frenchError(error) };
  revalidatePath('/espace', 'layout');
  revalidatePath(`/demandes/${requestId}`);
  return { ok: true, message: 'Recherche prolongée.' };
}

export async function setRequestOpen(requestId: string, open: boolean): Promise<ActionResult> {
  if (check(requestId)) return { ok: false, error: 'Requête invalide.' };
  const supabase = await getServerSupabase();
  const { error } = await supabase.from('requests').update({ status: open ? 'open' : 'closed' }).eq('id', requestId);
  if (error) return { ok: false, error: frenchError(error) };
  revalidatePath('/espace', 'layout');
  revalidatePath(`/demandes/${requestId}`);
  return { ok: true, message: open ? 'Recherche rouverte.' : 'Recherche close.' };
}

// ── Placard ──────────────────────────────────────────────────────────

export async function dismissMatch(itemId: string, requestId: string): Promise<ActionResult> {
  if (check(itemId, requestId)) return { ok: false, error: 'Requête invalide.' };
  const supabase = await getServerSupabase();
  const { error } = await supabase.from('closet_matches').update({ dismissed_at: new Date().toISOString() }).eq('item_id', itemId).eq('request_id', requestId);
  if (error) return { ok: false, error: frenchError(error) };
  revalidatePath('/espace/placard', 'layout');
  return { ok: true };
}

export async function setItemArchived(itemId: string, archived: boolean): Promise<ActionResult> {
  if (check(itemId)) return { ok: false, error: 'Requête invalide.' };
  const supabase = await getServerSupabase();
  const { error } = await supabase
    .from('items')
    .update(archived ? { status: 'archived', in_closet: false } : { status: 'available', in_closet: true })
    .eq('id', itemId);
  if (error) return { ok: false, error: frenchError(error) };
  revalidatePath('/espace/placard', 'layout');
  return { ok: true };
}

export async function deleteItem(itemId: string): Promise<ActionResult> {
  if (check(itemId)) return { ok: false, error: 'Requête invalide.' };
  const supabase = await getServerSupabase();
  const { data: item } = await supabase.from('items').select('photo_paths').eq('id', itemId).maybeSingle();
  const { error } = await supabase.from('items').delete().eq('id', itemId);
  if (error) {
    // Objet lié à une offre : on l'archive plutôt que de le supprimer.
    const archived = await setItemArchived(itemId, true);
    return archived.ok ? { ok: true, message: 'Cet objet est lié à une offre : il a été retiré du placard et archivé.' } : archived;
  }
  if (item?.photo_paths?.length) await supabase.storage.from('item-photos').remove(item.photo_paths);
  revalidatePath('/espace/placard', 'layout');
  return { ok: true };
}

// ── Notifications et réglages ────────────────────────────────────────

export async function markNotificationsRead(ids?: string[]): Promise<ActionResult> {
  const supabase = await getServerSupabase();
  let q = supabase.from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null);
  if (ids?.length) q = q.in('id', ids.filter((i) => UUID.test(i)));
  const { error } = await q;
  if (error) return { ok: false, error: frenchError(error) };
  revalidatePath('/', 'layout');
  return { ok: true };
}

export async function updateNotifyPrefs(prefs: Record<string, boolean>): Promise<ActionResult> {
  const allowed = ['offer_received', 'offer_update', 'message', 'appointment', 'closet_match'];
  const notify = Object.fromEntries(allowed.map((k) => [k, prefs[k] !== false]));
  const supabase = await getServerSupabase();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, error: 'Connectez-vous pour continuer.' };
  const { error } = await supabase.from('member_settings').update({ notify }).eq('user_id', auth.user.id);
  if (error) return { ok: false, error: frenchError(error) };
  revalidatePath('/espace/notifications');
  return { ok: true, message: 'Préférences enregistrées.' };
}

export async function updateProfile(input: { displayName: string; communeInsee: string | null; bio: string }): Promise<ActionResult> {
  const name = input.displayName.trim();
  if (name.length < 2 || name.length > 40) return { ok: false, error: 'Votre nom affiché doit contenir entre 2 et 40 caractères.' };
  const supabase = await getServerSupabase();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, error: 'Connectez-vous pour continuer.' };
  const { error } = await supabase
    .from('profiles')
    .update({ display_name: name, commune_insee: input.communeInsee, bio: input.bio.trim() || null })
    .eq('id', auth.user.id);
  if (error) return { ok: false, error: frenchError(error) };
  revalidatePath('/', 'layout');
  return { ok: true, message: 'Profil enregistré.' };
}

// ── Blocage ──────────────────────────────────────────────────────────

export async function blockUser(userId: string): Promise<ActionResult> {
  return check(userId) ?? rpc('block_user', { p_user_id: userId }, [`/membres/${userId}`]);
}

export async function unblockUser(userId: string): Promise<ActionResult> {
  if (check(userId)) return { ok: false, error: 'Requête invalide.' };
  const supabase = await getServerSupabase();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, error: 'Connectez-vous pour continuer.' };
  const { error } = await supabase.from('blocks').delete().eq('blocker_id', auth.user.id).eq('blocked_id', userId);
  if (error) return { ok: false, error: frenchError(error) };
  revalidatePath('/espace/profil');
  revalidatePath(`/membres/${userId}`);
  return { ok: true };
}

// ── Modération ───────────────────────────────────────────────────────

export async function adminResolveReport(reportId: string, action: 'dismiss' | 'resolve' | 'remove_content' | 'suspend_user', note: string): Promise<ActionResult> {
  return check(reportId) ?? rpc('admin_resolve_report', { p_report_id: reportId, p_action: action, p_note: note || null }, ['/admin']);
}

export async function adminLiftSuspension(userId: string): Promise<ActionResult> {
  return check(userId) ?? rpc('admin_lift_suspension', { p_user_id: userId }, ['/admin']);
}

// ── Session ──────────────────────────────────────────────────────────

export async function signOut(): Promise<void> {
  const supabase = await getServerSupabase();
  await supabase.auth.signOut();
  revalidatePath('/', 'layout');
  redirect('/');
}
