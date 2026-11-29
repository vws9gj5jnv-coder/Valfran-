import 'server-only';

import { cookies } from 'next/headers';
import type { RequestCriterion } from '@/lib/categories';
import { parsePlace, PLACE_COOKIE, type Place } from '@/lib/location';
import type { Evaluation } from '@/lib/match';
import { getServerSupabase, getViewer } from '@/lib/supabase/server';

/** Aperçu public d'une demande (résultat de search_requests). */
export type RequestSummary = {
  id: string;
  category: string;
  title: string;
  brand: string | null;
  reference: string | null;
  budget_cents: number;
  commune_name: string;
  department: string;
  photo_path: string | null;
  created_at: string;
  expires_at: string;
  buyer_id: string;
  buyer_name: string;
  distance_km: number | null;
  relevance?: number;
  total_count?: number;
};

export type MatchResult = Omit<RequestSummary, 'buyer_id' | 'relevance' | 'total_count'> & {
  radius_km: number;
  score: number;
  evaluation: Evaluation;
};

export type RequestDetail = {
  id: string;
  buyer_id: string;
  category: string;
  title: string;
  brand: string | null;
  reference: string | null;
  reference_strict: boolean;
  brand_strict: boolean;
  description: string | null;
  budget_cents: number;
  commune_insee: string;
  commune_name: string;
  department: string;
  lat: number;
  lon: number;
  radius_km: number;
  accepted_conditions: string[];
  criteria: RequestCriterion[];
  availability: string[];
  availability_note: string | null;
  photo_path: string | null;
  status: 'open' | 'reserved' | 'fulfilled' | 'closed' | 'removed';
  expires_at: string;
  created_at: string;
  updated_at: string;
};

export const REQUEST_COLUMNS =
  'id, buyer_id, category, title, brand, reference, reference_strict, brand_strict, description, budget_cents, commune_insee, commune_name, department, lat, lon, radius_km, accepted_conditions, criteria, availability, availability_note, photo_path, status, expires_at, created_at, updated_at';

export type SearchParams = {
  q?: string | null;
  category?: string | null;
  budgetMin?: number | null;
  budgetMax?: number | null;
  place?: Place | null;
  radiusKm?: number | null;
  sort?: 'recent' | 'proche' | 'budget' | 'pertinence';
  limit?: number;
  offset?: number;
};

export async function searchRequests(p: SearchParams): Promise<{ items: RequestSummary[]; total: number; error: boolean }> {
  const supabase = await getServerSupabase();
  const { data, error } = await supabase.rpc('search_requests', {
    p_q: p.q || null,
    p_category: p.category || null,
    p_budget_min: p.budgetMin ?? null,
    p_budget_max: p.budgetMax ?? null,
    p_lat: p.place?.lat ?? null,
    p_lon: p.place?.lon ?? null,
    p_radius_km: p.place ? (p.radiusKm ?? null) : null,
    p_sort: p.sort ?? 'recent',
    p_limit: p.limit ?? 24,
    p_offset: p.offset ?? 0,
  });
  if (error) {
    console.error('search_requests', error.message);
    return { items: [], total: 0, error: true };
  }
  const items = (data ?? []) as RequestSummary[];
  return { items, total: Number(items[0]?.total_count ?? 0), error: false };
}

export async function getRequest(id: string): Promise<RequestDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await getServerSupabase();
  const { data } = await supabase.from('requests').select(REQUEST_COLUMNS).eq('id', id).maybeSingle();
  return (data as RequestDetail | null) ?? null;
}

export type PublicProfile = {
  id: string;
  display_name: string;
  commune_name: string | null;
  department: string | null;
  bio: string | null;
  member_since: string;
  deals_count: number;
  rating_avg: number | null;
  rating_count: number;
  suspended: boolean;
};

export async function getPublicProfile(userId: string): Promise<PublicProfile | null> {
  const supabase = await getServerSupabase();
  const { data } = await supabase.rpc('get_public_profile', { p_user_id: userId });
  const row = Array.isArray(data) ? data[0] : data;
  return (row as PublicProfile | undefined) ?? null;
}

/** Commune de référence : cookie du visiteur, sinon commune du profil. */
export async function getVisitorPlace(): Promise<Place | null> {
  const store = await cookies();
  const fromCookie = parsePlace(store.get(PLACE_COOKIE)?.value);
  if (fromCookie) return fromCookie;
  const viewer = await getViewer();
  if (!viewer?.communeInsee) return null;
  return getPlaceByInsee(viewer.communeInsee);
}

export async function getPlaceByInsee(insee: string | null | undefined): Promise<Place | null> {
  if (!insee || !/^[0-9AB]{5}$/i.test(insee)) return null;
  const supabase = await getServerSupabase();
  const { data } = await supabase.from('communes').select('insee, name, department, lat, lon, postal_codes').eq('insee', insee).maybeSingle();
  if (!data) return null;
  return { insee: data.insee, name: data.name, department: data.department, lat: data.lat, lon: data.lon, postalCode: data.postal_codes?.[0] ?? null };
}
