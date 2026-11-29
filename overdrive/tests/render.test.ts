import { describe, expect, it } from 'vitest';
import { operatorTriangles } from '../src/render/character';
import { CHARACTER_IDS } from '../src/config/characters';

describe('operator render budget', () => {
  it('in-game LOD stays light enough for 12 skinned operators on mobile', () => {
    for (const id of CHARACTER_IDS) {
      const low = operatorTriangles(id, 'low');
      const high = operatorTriangles(id, 'high');
      console.log(`${id}: low ${low} tris, high ${high} tris`);
      // 12 operators × budget must leave room for the arena and effects.
      expect(low).toBeLessThan(4500);
      expect(high).toBeLessThan(14000);
      expect(low).toBeLessThan(high * 0.6);
    }
  });
});
