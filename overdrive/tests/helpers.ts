import type { MapDef } from '../src/config/maps/types';
import { emptyInput, type InputCmd, type Player, type PlayerSetup } from '../src/sim/types';
import { World } from '../src/sim/world';
import type { WeaponId } from '../src/config/weapons';
import type { CharacterId } from '../src/config/characters';

/** Empty 40x40 arena with one wall block, a crate, a barrel and two pads. */
export function testMap(overrides: Partial<MapDef> = {}): MapDef {
  return {
    id: 'test',
    nameKey: 'map.test',
    halfW: 20,
    halfH: 20,
    walls: [{ minX: 10, minY: -1, maxX: 11, maxY: 1, style: 'machine', height: 2, variant: 0 }],
    pillars: [],
    crates: [{ minX: -15.5, minY: 14.5, maxX: -14.5, maxY: 15.5, hp: 50 }],
    barrels: [{ x: -15, y: -15 }],
    doors: [],
    hazards: [],
    spawns: [
      { x: -18, y: -18 },
      { x: 18, y: 18 },
      { x: -18, y: 18 },
      { x: 18, y: -18 },
    ],
    extractionPads: [
      { x: 0, y: 15 },
      { x: 0, y: -15 },
    ],
    cellSpots: [],
    weaponPods: [],
    coreDrops: [{ x: 0, y: 0 }],
    lamps: [],
    ...overrides,
  };
}

export function setups(n: number, weapon: WeaponId = 'vortex', character: CharacterId = 'bolt'): PlayerSetup[] {
  return Array.from({ length: n }, (_, i) => ({ name: `P${i}`, isBot: i > 0, character, weapon }));
}

/** Creates a live world (intro skipped) with players parked far apart. */
export function liveWorld(n = 2, opts: { weapon?: WeaponId; character?: CharacterId; map?: MapDef; seed?: number } = {}): World {
  const w = new World(opts.map ?? testMap(), setups(n, opts.weapon, opts.character), { seed: opts.seed ?? 1234 });
  skipIntro(w);
  return w;
}

/** Skips the countdown and removes the opening spawn protection (tested separately). */
export function skipIntro(w: World): void {
  while (w.phase === 'intro') w.step([]);
  for (const p of w.players) p.invuln = 0;
}

export function place(p: Player, x: number, y: number, aim = 0): void {
  p.x = p.prevX = x;
  p.y = p.prevY = y;
  p.vx = p.vy = p.kx = p.ky = 0;
  p.aim = aim;
  p.invuln = 0;
}

export function input(partial: Partial<InputCmd> = {}): InputCmd {
  return { ...emptyInput(), ...partial };
}

/** Steps the world `seconds`, feeding a per-player input function. */
export function run(w: World, seconds: number, inputs: (w: World, tick: number) => (InputCmd | undefined)[] = () => []): void {
  const ticks = Math.round(seconds / w.dt);
  for (let i = 0; i < ticks; i++) w.step(inputs(w, i));
}

export function collect<T extends string>(w: World, seconds: number, type: T, inputs: (w: World, tick: number) => (InputCmd | undefined)[] = () => []) {
  const out: Extract<World['events'][number], { t: T }>[] = [];
  const ticks = Math.round(seconds / w.dt);
  for (let i = 0; i < ticks; i++) {
    w.step(inputs(w, i));
    for (const e of w.events) if (e.t === type) out.push(e as Extract<World['events'][number], { t: T }>);
  }
  return out;
}

/** Fast-forwards the match clock without simulating combat. */
export function advanceMatchTime(w: World, toSeconds: number): void {
  while (w.matchTime < toSeconds && w.phase === 'live') w.step([]);
}
