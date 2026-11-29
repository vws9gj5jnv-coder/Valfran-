/** Commune de référence du visiteur (cookie) — jamais de position précise conservée. */

export type Place = {
  insee: string;
  name: string;
  department: string;
  lat: number;
  lon: number;
  postalCode?: string | null;
};

export const PLACE_COOKIE = 'bingo_lieu';

export function serializePlace(p: Place): string {
  return encodeURIComponent(
    JSON.stringify({ i: p.insee, n: p.name, d: p.department, a: Math.round(p.lat * 1e4) / 1e4, o: Math.round(p.lon * 1e4) / 1e4, c: p.postalCode ?? null }),
  );
}

export function parsePlace(value: string | null | undefined): Place | null {
  if (!value) return null;
  try {
    const raw = JSON.parse(decodeURIComponent(value));
    if (typeof raw?.i !== 'string' || typeof raw?.n !== 'string' || typeof raw?.a !== 'number' || typeof raw?.o !== 'number') return null;
    return { insee: raw.i, name: raw.n, department: String(raw.d ?? ''), lat: raw.a, lon: raw.o, postalCode: raw.c ?? null };
  } catch {
    return null;
  }
}

/** Côté navigateur : mémorise la commune pendant un an. */
export function rememberPlace(p: Place | null) {
  if (typeof document === 'undefined') return;
  if (!p) {
    document.cookie = `${PLACE_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
    return;
  }
  document.cookie = `${PLACE_COOKIE}=${serializePlace(p)}; Path=/; Max-Age=${60 * 60 * 24 * 365}; SameSite=Lax`;
}

export function placeLabel(p: Pick<Place, 'name' | 'department'>): string {
  return p.department ? `${p.name} (${p.department})` : p.name;
}
