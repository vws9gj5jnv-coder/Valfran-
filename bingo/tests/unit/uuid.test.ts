import { afterEach, describe, expect, it, vi } from 'vitest';
import { newId } from '@/lib/uuid';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('identifiants aléatoires', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('utilise crypto.randomUUID quand il existe', () => {
    expect(newId()).toMatch(UUID_V4);
  });

  it('fonctionne hors contexte sécurisé (téléphone en http sur le réseau local)', () => {
    const real = globalThis.crypto;
    vi.stubGlobal('crypto', { getRandomValues: real.getRandomValues.bind(real) });
    const ids = new Set(Array.from({ length: 200 }, () => newId()));
    expect(ids.size).toBe(200);
    for (const id of ids) expect(id).toMatch(UUID_V4);
  });
});
