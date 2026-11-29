import { describe, expect, it } from 'vitest';
import { detectReference, inferAttributes, modelCandidates, modelReflike, normalizeRef, refRelation } from '@/lib/refs';

describe('normalisation des références', () => {
  it('ignore espaces, tirets, points et casse', () => {
    expect(normalizeRef('DTW 285')).toBe('dtw285');
    expect(normalizeRef('dtw-285')).toBe('dtw285');
    expect(normalizeRef('D.T.W 285')).toBe('dtw285');
    expect(normalizeRef('  ')).toBeNull();
  });

  it('garde deux modèles différents distincts', () => {
    expect(normalizeRef('DTW2850')).not.toBe(normalizeRef('DTW285'));
    expect(refRelation('dtw285', 'dtw300')).toBe('different');
    expect(refRelation('dtw285', 'dtw2850')).toBe('different');
  });

  it('reconnaît une variante de kit (suffixe de lettres)', () => {
    expect(refRelation('dtw285', 'dtw285z')).toBe('variant');
    expect(refRelation('dtw285rtj', 'dtw285')).toBe('variant');
    expect(refRelation('dtw285', 'dtw285')).toBe('exact');
  });

  it('retrouve la référence dans une saisie libre, même coupée par une espace', () => {
    expect(modelCandidates('Boulonneuse Makita DTW 285 18V')).toContain('dtw285');
    expect(modelCandidates('DTW2850')).not.toContain('dtw285');
  });

  it('ne prend pas une unité pour une référence', () => {
    expect(modelReflike('Boulonneuse Makita 18V 5Ah')).toEqual([]);
    expect(modelReflike('Makita DTW 285')).toContain('dtw285');
  });

  it('propose la référence repérée dans un titre', () => {
    expect(detectReference('Boulonneuse Makita DTW285 18V')).toBe('DTW285');
    expect(detectReference('Makita HS 7601')).toBe('HS 7601');
    expect(detectReference('Pantalon de travail noir')).toBeNull();
  });

  it('déduit quelques caractéristiques du nom', () => {
    expect(inferAttributes('Boulonneuse 18V sans batterie')).toMatchObject({ voltage: 18, battery: 'sans' });
    expect(inferAttributes('Perceuse 18 V avec 2 batteries 5Ah')).toMatchObject({ voltage: 18, battery: 'avec' });
    expect(inferAttributes('Objectif 50 mm')).toMatchObject({ focal: '50' });
  });
});
