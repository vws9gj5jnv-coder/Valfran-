import { describe, expect, it } from 'vitest';
import { explainSummary, missingRequired, type Evaluation } from '@/lib/match';

const evaluation: Evaluation = {
  relevant: true,
  eligible: true,
  score: 102,
  distance_km: 18.2,
  unknown_required: 1,
  criteria: [
    { key: 'reference', status: 'ok', detail: 'exact', required: true, value: 'DTW285' },
    { key: 'brand', status: 'ok', required: false, value: 'Makita' },
    { key: 'distance', status: 'ok', value: 18.2, radius: 30 },
    { key: 'battery', status: 'optional', required: false, value: 'indifferent' },
    { key: 'voltage', status: 'unknown', required: true, value: 18 },
  ],
};

describe('explication des correspondances', () => {
  it('résume en quelques mots, référence et distance en tête', () => {
    expect(explainSummary(evaluation, 'outillage', 3)).toBe('Référence exacte · À 18 km · Tension à vérifier');
    expect(explainSummary(evaluation, 'outillage')).toContain('Batterie facultative');
  });

  it('signale les critères exigés à vérifier', () => {
    expect(missingRequired(evaluation).map((c) => c.key)).toEqual(['voltage']);
  });

  it('distingue variante et référence manquante', () => {
    const variant: Evaluation = { ...evaluation, criteria: [{ key: 'reference', status: 'unknown', detail: 'variant', required: true }] };
    expect(explainSummary(variant)).toBe('Variante de la référence · à vérifier');
    const missing: Evaluation = { ...evaluation, criteria: [{ key: 'reference', status: 'unknown', detail: 'missing', required: true }] };
    expect(explainSummary(missing)).toBe('Référence à vérifier');
  });
});
