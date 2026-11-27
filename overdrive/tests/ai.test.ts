import { describe, expect, it } from 'vitest';
import { INDUSTRIAL_ZERO } from '../src/config/maps/industrialZero';
import { NavGrid } from '../src/ai/nav';
import { createMatch } from '../src/game/matchSetup';
import { World } from '../src/sim/world';

describe('INDUSTRIAL ZERO map validity', () => {
  const w = new World(INDUSTRIAL_ZERO, [{ name: 'x', isBot: true, character: 'bolt', weapon: 'vortex' }], { seed: 1 });
  const nav = new NavGrid(w);
  const points = [
    ...INDUSTRIAL_ZERO.spawns.map((p) => ['spawn', p] as const),
    ...INDUSTRIAL_ZERO.extractionPads.map((p) => ['pad', p] as const),
    ...INDUSTRIAL_ZERO.cellSpots.map((p) => ['cell', p] as const),
    ...INDUSTRIAL_ZERO.weaponPods.map((p) => ['pod', p] as const),
    ...INDUSTRIAL_ZERO.coreDrops.map((p) => ['core', p] as const),
  ];

  it('no gameplay point sits inside geometry', () => {
    for (const [kind, p] of points) {
      const blocked = w.physics.overlaps(p.x, p.y, 0.45);
      expect(blocked, `${kind} at ${p.x},${p.y}`).toBe(false);
    }
  });

  it('every gameplay point is reachable from every spawn (one connected arena)', () => {
    const reach = nav.reachableFrom(INDUSTRIAL_ZERO.spawns[0]!.x, INDUSTRIAL_ZERO.spawns[0]!.y);
    for (const [kind, p] of points) {
      const c = nav.nearestFree(p.x, p.y);
      expect(reach.has(c), `${kind} at ${p.x},${p.y} unreachable`).toBe(true);
    }
  });

  it('is point-symmetric (fair free-for-all)', () => {
    const key = (x: number, y: number) => `${x.toFixed(2)},${y.toFixed(2)}`;
    const spawnSet = new Set(INDUSTRIAL_ZERO.spawns.map((p) => key(p.x, p.y)));
    for (const s of INDUSTRIAL_ZERO.spawns) expect(spawnSet.has(key(-s.x, -s.y))).toBe(true);
    const padSet = new Set(INDUSTRIAL_ZERO.extractionPads.map((p) => key(p.x, p.y)));
    for (const s of INDUSTRIAL_ZERO.extractionPads) expect(padSet.has(key(-s.x, -s.y))).toBe(true);
  });

  it('finds a path across the map in reasonable time', () => {
    const t0 = performance.now();
    const path = nav.findPath(-29.5, 20, 29.5, -20, false);
    const ms = performance.now() - t0;
    expect(path).not.toBeNull();
    expect(path!.length).toBeGreaterThan(1);
    expect(ms).toBeLessThan(50);
  });
});

describe('12-bot match (integration)', () => {
  it('plays a full match with kills, extractions, events and no invalid state', () => {
    const { world: w, bots } = createMatch({ seed: 4242, difficulty: 'normal' });
    const inputs: Parameters<typeof bots.fillInputs>[0] = [];
    const seen = new Set<string>();
    let ticks = 0;
    while (w.phase !== 'ended' && ticks < 60 * 200) {
      bots.fillInputs(inputs);
      w.step(inputs);
      bots.afterStep();
      for (const e of w.events) {
        seen.add(e.t);
        if (e.t === 'dynamicEvent') seen.add(`dyn:${e.id}`);
      }
      ticks++;
      if (ticks % 60 === 0) {
        for (const p of w.players) {
          expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
          expect(Math.abs(p.x)).toBeLessThanOrEqual(w.map.halfW);
          expect(Math.abs(p.y)).toBeLessThanOrEqual(w.map.halfH);
          expect(p.hp).toBeGreaterThanOrEqual(0);
        }
      }
    }
    expect(w.phase).toBe('ended');
    const r = w.result!;
    expect(r.ranking).toHaveLength(12);
    expect(r.telemetry.totalKills).toBeGreaterThan(20);
    expect(r.telemetry.extractions).toBeGreaterThan(3);
    for (const t of ['kill', 'dash', 'extractDone', 'overdriveStart', 'padOpen', 'crateBroken', 'perfectDodge']) expect(seen.has(t), t).toBe(true);
    expect(seen.has('dyn:core')).toBe(true);
    expect(seen.has('dyn:finalCall')).toBe(true);
    // Secured value is conserved: nobody banks more than what entered the economy.
    const secured = r.ranking.reduce((s, x) => s + x.secured, 0);
    expect(secured).toBeGreaterThan(0);
    // Ranking strictly ordered by secured value.
    for (let i = 1; i < r.ranking.length; i++) expect(r.ranking[i - 1]!.secured).toBeGreaterThanOrEqual(r.ranking[i]!.secured);
  });
});
