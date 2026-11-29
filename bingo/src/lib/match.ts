/** Explications des correspondances, à partir des codes renvoyés par la base. */
import { criterionDef, MOUNTS } from '@/lib/categories';
import { formatDistance } from '@/lib/format';

export type CriterionStatus = 'ok' | 'optional' | 'unknown' | 'mismatch';

export type CriterionEval = {
  key: string;
  status: CriterionStatus;
  required?: boolean;
  value?: unknown;
  item_value?: unknown;
  detail?: string;
  radius?: number;
};

export type Evaluation = {
  relevant?: boolean;
  eligible: boolean;
  score: number;
  distance_km: number | null;
  unknown_required: number;
  criteria: CriterionEval[];
};

export type ExplanationPart = { key: string; label: string; tone: 'ok' | 'neutral' | 'check' | 'warn' };

function lower(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/** Traduit un critère évalué en quelques mots. */
export function describeCriterion(c: CriterionEval, category?: string | null): ExplanationPart | null {
  const def = criterionDef(category, c.key);
  switch (c.key) {
    case 'reference':
      if (c.status === 'ok') return { key: c.key, label: 'Référence exacte', tone: 'ok' };
      if (c.detail === 'variant') return { key: c.key, label: 'Variante de la référence · à vérifier', tone: 'check' };
      if (c.status === 'mismatch') return { key: c.key, label: 'Autre référence, équivalent accepté', tone: 'warn' };
      return { key: c.key, label: 'Référence à vérifier', tone: 'check' };
    case 'brand':
      if (c.status === 'ok') return { key: c.key, label: 'Même marque', tone: 'ok' };
      if (c.status === 'mismatch') return { key: c.key, label: 'Autre marque', tone: 'warn' };
      return c.required ? { key: c.key, label: 'Marque à vérifier', tone: 'check' } : null;
    case 'distance': {
      const label = formatDistance(Number(c.value));
      if (c.status === 'ok') return { key: c.key, label, tone: 'neutral' };
      return { key: c.key, label: `${label}, au-delà de son rayon`, tone: 'check' };
    }
    case 'condition':
      return c.status === 'ok'
        ? { key: c.key, label: 'État accepté', tone: 'ok' }
        : { key: c.key, label: 'État non accepté', tone: 'warn' };
  }

  const label = def?.label ?? c.key;
  if (def?.kind === 'tri') {
    if (c.status === 'optional') return { key: c.key, label: `${label} ${def.feminine ? 'facultative' : 'facultatif'}`, tone: 'neutral' };
    if (c.status === 'ok') return { key: c.key, label: c.value === 'avec' ? `Avec ${lower(label)}` : `Sans ${lower(label)}`, tone: 'ok' };
    if (c.status === 'unknown') return { key: c.key, label: `${label} à vérifier`, tone: 'check' };
    return { key: c.key, label: c.value === 'avec' ? `${label} exigé${def.feminine ? 'e' : ''}` : `Sans ${lower(label)} exigé`, tone: 'warn' };
  }
  if (c.status === 'optional') return null;
  if (c.status === 'unknown') return { key: c.key, label: `${label} à vérifier`, tone: c.required ? 'check' : 'neutral' };
  if (c.status === 'mismatch') return { key: c.key, label: `${label} différent${def?.feminine ? 'e' : ''}`, tone: 'warn' };
  // ok
  if (c.key === 'voltage') return { key: c.key, label: `${c.value} V`, tone: 'ok' };
  if (c.key === 'mount') return { key: c.key, label: `Monture ${MOUNTS.includes(String(c.value)) ? c.value : 'identique'}`, tone: 'ok' };
  if (c.key === 'focal') return { key: c.key, label: `Focale ${c.value} mm`, tone: 'ok' };
  if (c.key === 'size_label') return { key: c.key, label: `Taille ${c.value}`, tone: 'ok' };
  if (def?.kind === 'number') return { key: c.key, label: `${label} conforme`, tone: 'ok' };
  return { key: c.key, label: `${label} conforme`, tone: 'ok' };
}

/** Toutes les parties d'une explication, dans l'ordre d'importance. */
export function explainParts(ev: Evaluation | null | undefined, category?: string | null): ExplanationPart[] {
  if (!ev?.criteria) return [];
  const parts = ev.criteria.map((c) => describeCriterion(c, category)).filter((p): p is ExplanationPart => p !== null);
  const refExact = parts.some((p) => p.key === 'reference' && p.tone === 'ok');
  return parts.filter((p) => !(refExact && p.key === 'brand' && p.tone === 'ok'));
}

/**
 * Résumé en quelques mots : « Référence exacte · À 18 km · Batterie facultative ».
 * Priorité : référence, distance, informations à vérifier, puis le reste.
 */
export function explainSummary(ev: Evaluation | null | undefined, category?: string | null, max = 4): string {
  const parts = explainParts(ev, category);
  const rank = (p: ExplanationPart) => {
    if (p.key === 'reference') return 0;
    if (p.key === 'distance') return 1;
    if (p.tone === 'check') return 2;
    if (p.tone === 'warn') return 3;
    if (p.tone === 'neutral') return 4;
    return 5;
  };
  return [...parts]
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, max)
    .map((p) => p.label)
    .join(' · ');
}

/** Critères exigés dont l'information manque : à confirmer par le vendeur avant l'envoi. */
export function missingRequired(ev: Evaluation | null | undefined): CriterionEval[] {
  if (!ev?.criteria) return [];
  return ev.criteria.filter((c) => c.status === 'unknown' && c.required && !['reference', 'brand', 'distance'].includes(c.key));
}
