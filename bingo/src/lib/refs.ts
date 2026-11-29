/**
 * Normalisation des références — miroir exact des fonctions SQL (supabase/migrations/*_foundations.sql
 * et *_matching.sql). Sert aux suggestions côté navigateur et aux tests ; la décision finale
 * est toujours prise par la base de données.
 */

function unaccentLower(text: string): string {
  return text
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

/** « DTW 285 », « dtw-285 », « DTW.285 » → « dtw285 ». */
export function normalizeRef(text: string | null | undefined): string | null {
  const out = unaccentLower(text ?? '').replace(/[^a-z0-9]/g, '');
  return out === '' ? null : out;
}

export function normText(text: string | null | undefined): string {
  return unaccentLower(text ?? '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const SPEC = /^[0-9]+(v|ah|mah|mm|cm|m|w|kw|kg|g|l|ml|nm|bar|bars|rpm|po|pouces|go|to|mo|hz|db|ans|an|eur|e)$/;

export function isSpecToken(token: string): boolean {
  return SPEC.test(token);
}

type Kind = 'spec' | 'num' | 'alpha' | 'mixed';

function kindOf(token: string): Kind {
  if (isSpecToken(token)) return 'spec';
  if (/^[0-9]+$/.test(token)) return 'num';
  if (/^[a-z]+$/.test(token)) return 'alpha';
  return 'mixed';
}

/** Groupes de 1 à 3 mots consécutifs contenant un chiffre (miroir de public.ref_grams). */
export function refGrams(text: string | null | undefined): { gram: string; reflike: boolean }[] {
  const tokens = unaccentLower(text ?? '')
    .split(/\s+/)
    .map((raw) => raw.replace(/[^a-z0-9]/g, ''))
    .filter((t) => t !== '');
  const map = new Map<string, boolean>();
  const add = (parts: string[]) => {
    const gram = parts.join('');
    if (gram.length < 3 || !/[0-9]/.test(gram)) return;
    const kinds = parts.map(kindOf);
    const reflike = kinds.includes('mixed') || (kinds.includes('alpha') && kinds.includes('num'));
    map.set(gram, (map.get(gram) ?? false) || reflike);
  };
  for (let i = 0; i < tokens.length; i++) {
    add([tokens[i]]);
    if (i + 1 < tokens.length) add([tokens[i], tokens[i + 1]]);
    if (i + 2 < tokens.length) add([tokens[i], tokens[i + 1], tokens[i + 2]]);
  }
  return [...map.entries()].map(([gram, reflike]) => ({ gram, reflike }));
}

export function modelCandidates(title?: string | null, reference?: string | null, brand?: string | null): string[] {
  const set = new Set(refGrams(`${title ?? ''} ${reference ?? ''} ${brand ?? ''}`).map((g) => g.gram));
  const ref = normalizeRef(reference);
  if (ref) set.add(ref);
  return [...set];
}

export function modelReflike(title?: string | null, reference?: string | null): string[] {
  const set = new Set(
    refGrams(`${title ?? ''} ${reference ?? ''}`)
      .filter((g) => g.reflike && g.gram.length >= 4)
      .map((g) => g.gram),
  );
  const ref = normalizeRef(reference);
  if (ref && ref.length >= 3) set.add(ref);
  return [...set];
}

/** 'exact', 'variant' (suffixe de 1 à 3 lettres après un chiffre) ou 'different'. */
export function refRelation(a: string | null, b: string | null): 'exact' | 'variant' | 'different' | null {
  if (!a || !b) return null;
  if (a === b) return 'exact';
  const isVariant = (base: string, longer: string) =>
    base.length >= 4 && longer.length > base.length && longer.startsWith(base) && /[0-9]$/.test(base) && /^[a-z]{1,3}$/.test(longer.slice(base.length));
  if (isVariant(a, b) || isVariant(b, a)) return 'variant';
  return 'different';
}

/**
 * Repère une référence probable dans un nom saisi librement, pour proposer de la renseigner :
 * « Boulonneuse Makita DTW285 18V » → « DTW285 ».
 */
export function detectReference(text: string): string | null {
  const words = text.trim().split(/\s+/);
  for (let i = 0; i < words.length; i++) {
    const w = words[i].replace(/[^A-Za-z0-9\-./]/g, '');
    const n = normalizeRef(w) ?? '';
    if (n.length >= 4 && /[a-z]/.test(n) && /[0-9]/.test(n) && !isSpecToken(n)) return w;
    // « DTW 285 » : lettres puis nombre
    if (/^[A-Za-z]{2,5}$/.test(w) && i + 1 < words.length && /^\d{2,5}[A-Za-z]{0,3}$/.test(words[i + 1]) && !isSpecToken(words[i + 1].toLowerCase())) {
      return `${w} ${words[i + 1]}`;
    }
  }
  return null;
}

/** Déduit quelques caractéristiques d'un nom libre : tension, batterie, focale, gaucher. */
export function inferAttributes(text: string): Record<string, string | number | boolean> {
  const t = normText(text);
  const attrs: Record<string, string | number | boolean> = {};
  const volt = t.match(/(?:^| )(\d{1,2})(?: )?v(?: |$)/);
  if (volt) attrs.voltage = Number(volt[1]);
  if (/(^| )(sans batterie|machine nue|outil nu|nu)( |$)/.test(t)) attrs.battery = 'sans';
  else if (/(^| )(avec|\+) ?(\d )?batteries?( |$)/.test(t) || /(^| )\d ?ah( |$)/.test(t)) attrs.battery = 'avec';
  if (/(^| )sans chargeur( |$)/.test(t)) attrs.charger = 'sans';
  else if (/(^| )(avec|\+) ?chargeur( |$)/.test(t)) attrs.charger = 'avec';
  const focal = t.match(/(?:^| )(\d{1,3}(?: \d{1,3})?) ?mm(?: |$)/);
  if (focal) attrs.focal = focal[1].replace(' ', '-');
  if (/(^| )gaucher( |$)/.test(t)) attrs.left_handed = true;
  return attrs;
}
