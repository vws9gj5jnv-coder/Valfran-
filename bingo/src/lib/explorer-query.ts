/** Paramètres d'URL de l'explorateur (partagés entre serveur et navigateur). */
export type ExplorerState = {
  q: string;
  cat: string;
  min: string;
  max: string;
  ou: string;
  rayon: string;
  tri: string;
};

export function toQuery(s: Partial<ExplorerState> & { n?: string }): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(s)) {
    if (v) params.set(k, String(v));
  }
  const q = params.toString();
  return q ? `?${q}` : '';
}
