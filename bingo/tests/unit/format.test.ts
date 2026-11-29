import { describe, expect, it } from 'vitest';
import { detectCategory } from '@/lib/categories';
import { formatBudget, formatDateTime, formatDistance, formatFreshness, parseEurosToCents } from '@/lib/format';
import { safeNext } from '@/lib/safe-redirect';

const nbsp = (s: string) => s.replace(/[  ]/g, ' ');

describe('formats français', () => {
  it('affiche les euros et les budgets', () => {
    expect(nbsp(formatBudget(12000))).toBe('jusqu’à 120 €'.replace('’', "'"));
    expect(nbsp(formatBudget(12550))).toBe("jusqu'à 125,50 €");
    expect(nbsp(formatBudget(150000))).toBe("jusqu'à 1 500 €");
  });

  it('comprend une saisie de prix', () => {
    expect(parseEurosToCents('120')).toBe(12000);
    expect(parseEurosToCents('120,5')).toBe(12050);
    expect(parseEurosToCents('1 200 €')).toBe(120000);
    expect(parseEurosToCents('douze')).toBeNull();
  });

  it('affiche distances et fraîcheur', () => {
    expect(formatDistance(18.4)).toBe('À 18 km');
    expect(formatDistance(0.4)).toBe('À moins de 1 km');
    const now = new Date('2026-12-05T12:00:00+01:00');
    expect(formatFreshness(new Date(now.getTime() - 2 * 3600_000), now)).toBe('il y a 2 h');
    expect(formatFreshness(new Date(now.getTime() - 26 * 3600_000), now)).toBe('hier');
    expect(formatFreshness(new Date(now.getTime() - 3 * 86400_000), now)).toBe('il y a 3 jours');
  });

  it('écrit les dates à la française', () => {
    expect(formatDateTime('2026-12-05T09:30:00Z')).toBe('samedi 5 décembre à 10 h 30');
    expect(formatDateTime('2026-12-01T09:00:00Z')).toBe('mardi 1er décembre à 10 h');
  });
});

describe('catégories et redirections', () => {
  it('devine la catégorie', () => {
    expect(detectCategory('Boulonneuse Makita')).toBe('outillage');
    expect(detectCategory('Objectif Canon 50 mm')).toBe('photo');
    expect(detectCategory('Pantalon de travail')).toBe('vetements');
    expect(detectCategory('Guitare folk')).toBe('musique');
    expect(detectCategory('Machine à coudre')).toBe('maison');
  });

  it('refuse les redirections externes', () => {
    expect(safeNext('/espace')).toBe('/espace');
    expect(safeNext('//evil.example')).toBe('/espace');
    expect(safeNext('https://evil.example')).toBe('/espace');
  });
});
