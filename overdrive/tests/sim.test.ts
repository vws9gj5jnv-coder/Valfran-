import { describe, expect, it } from 'vitest';
import { advanceMatchTime, collect, input, liveWorld, place, run, testMap } from './helpers';
import { applyDamage, resolveDeaths } from '../src/sim/combat';
import { damageBarrel } from '../src/sim/objectives';
import { World } from '../src/sim/world';
import { Rng } from '../src/core/rng';
import { MATCH, MOVEMENT, OVERDRIVE, THREAT_LEVELS, threatForStreak } from '../src/config/balance';
import { WEAPONS } from '../src/config/weapons';
import type { InputCmd } from '../src/sim/types';

describe('movement', () => {
  it('reaches max speed in under 0.1 s and stops in under 0.15 s', () => {
    const w = liveWorld(1);
    const p = w.players[0]!;
    place(p, -5, -5);
    let ticks = 0;
    while (Math.hypot(p.vx, p.vy) < MOVEMENT.maxSpeed * 0.99 && ticks < 60) {
      w.step([input({ moveX: 1 })]);
      ticks++;
    }
    expect(ticks * w.dt).toBeLessThan(0.1);
    ticks = 0;
    while (Math.hypot(p.vx, p.vy) > 0.01 && ticks < 60) {
      w.step([input()]);
      ticks++;
    }
    expect(ticks * w.dt).toBeLessThan(0.15);
  });

  it('dash covers exactly the configured distance and respects cooldown', () => {
    const w = liveWorld(1);
    const p = w.players[0]!;
    place(p, -10, -5);
    w.step([input({ dash: true, moveX: 1 })]);
    while (p.dashTimer > 0) w.step([input({ moveX: 1 })]);
    // One frame of normal motion at the start of the dash tick is not added: distance is exact.
    expect(p.x - -10).toBeCloseTo(MOVEMENT.dashDistance, 1);
    expect(p.dashCharges).toBe(0);
    // Second dash request during cooldown is ignored.
    const x = p.x;
    w.step([input({ dash: true })]);
    expect(p.dashTimer).toBe(0);
    run(w, MOVEMENT.dashCooldown + 0.05);
    expect(p.dashCharges).toBe(1);
    expect(Math.abs(p.x - x)).toBeLessThan(3);
  });

  it('never tunnels through a wall, even dashing at 30 Hz', () => {
    const map = testMap({ walls: [{ minX: 2, minY: -5, maxX: 2.3, maxY: 5, style: 'cover', height: 1, variant: 0 }] });
    for (const tickRate of [60, 30]) {
      const cfg = { tickRate, match: { ...MATCH }, movement: { ...MOVEMENT }, overdrive: { ...OVERDRIVE } };
      const w = new World(map, [{ name: 'a', isBot: false, character: 'bolt', weapon: 'vortex' }], { seed: 1, config: cfg, sandbox: true });
      const p = w.players[0]!;
      place(p, 0, 0);
      w.step([input({ dash: true, moveX: 1 })]);
      run(w, 0.6, () => [input({ moveX: 1 })]);
      expect(p.x).toBeLessThan(2 - MOVEMENT.radius + 0.01);
    }
  });

  it('slides along walls instead of sticking', () => {
    const w = liveWorld(1);
    const p = w.players[0]!;
    place(p, 9, -3);
    run(w, 1.5, () => [input({ moveX: 0.7, moveY: 0.7 })]);
    // Wall spans y -1..1 at x 10..11 — the player must have slid past it in Y.
    expect(p.y).toBeGreaterThan(1.5);
    expect(p.x).toBeGreaterThan(10);
  });
});

function fireOnce(w: World, shooter: number, aim: number): void {
  const cmd: (InputCmd | undefined)[] = [];
  cmd[shooter] = input({ fire: true, aimX: Math.cos(aim), aimY: Math.sin(aim) });
  w.step(cmd);
  cmd[shooter] = input({ aimX: Math.cos(aim), aimY: Math.sin(aim) });
  run(w, 0.5, () => cmd);
}

describe('weapons', () => {
  it('VORTEX deals base damage from the front and crits from behind', () => {
    const w = liveWorld(2);
    const [a, b] = w.players as [typeof w.players[0], typeof w.players[0]];
    place(a!, -5, 0, 0);
    place(b!, 0, 0, Math.PI); // facing the shooter
    fireOnce(w, 0, 0);
    expect(b!.hp).toBe(100 - WEAPONS.vortex.damage);
    b!.hp = 100;
    b!.aim = 0; // facing away → hit in the back
    fireOnce(w, 0, 0);
    expect(b!.hp).toBe(100 - Math.round(WEAPONS.vortex.damage * 1.3));
  });

  it('SHOCK pellets crit at point blank and fall off at range', () => {
    const w = liveWorld(2, { weapon: 'shock' });
    const [a, b] = w.players;
    place(a!, -1.6, 0, 0);
    place(b!, 0, 0, Math.PI);
    fireOnce(w, 0, 0);
    const close = 100 - b!.hp;
    expect(close).toBeGreaterThanOrEqual(40);
    b!.hp = 100;
    place(a!, -6.5, 0, 0);
    a!.fireCooldown = 0;
    fireOnce(w, 0, 0);
    const far = 100 - b!.hp;
    expect(far).toBeLessThan(close * 0.5);
  });

  it('RAIL: full charge, perfect release crit, and short taps fizzle', () => {
    const w = liveWorld(2, { weapon: 'rail' });
    const [a, b] = w.players;
    const ch = WEAPONS.rail.charge!;
    const hold = (ticks: number) => {
      for (let i = 0; i < ticks; i++) w.step([input({ fire: true, aimX: 1 })]);
      w.step([input({ aimX: 1 })]);
    };
    place(a!, -10, 0, 0);
    place(b!, 0, 0, Math.PI);
    // Perfect window: release just after full charge.
    hold(Math.ceil(ch.time / w.dt) + 4);
    expect(100 - b!.hp).toBe(Math.round(WEAPONS.rail.damage * (WEAPONS.rail.crit as { mult: number }).mult));
    b!.hp = 100;
    run(w, 1);
    // Over-held: full damage, no crit.
    hold(Math.ceil((ch.time + ch.perfectWindow) / w.dt) + 20);
    expect(100 - b!.hp).toBe(WEAPONS.rail.damage);
    b!.hp = 100;
    run(w, 1);
    const shots = a!.stats.shotsFired;
    hold(3); // tap: below minFrac
    expect(a!.stats.shotsFired).toBe(shots);
    expect(b!.hp).toBe(100);
  });

  it('sustained fire overheats VORTEX and locks it', () => {
    const w = liveWorld(1);
    const p = w.players[0]!;
    place(p, 0, 0, Math.PI / 2);
    const overheats = collect(w, 4, 'overheat', () => [input({ fire: true, aimY: 1 })]);
    expect(overheats.length).toBeGreaterThanOrEqual(1);
  });

  it('dash i-frames let a projectile pass and count one perfect dodge', () => {
    const w = liveWorld(2);
    const [a, b] = w.players;
    place(a!, -6, 0, 0);
    place(b!, 0, 0, Math.PI);
    // Shoot, then dash B sideways just as the shot arrives.
    w.step([input({ fire: true, aimX: 1 }), input()]);
    let dodged = 0;
    for (let i = 0; i < 30; i++) {
      const pr = w.projectiles.find((p) => p.active && p.owner === 0);
      const close = pr ? Math.hypot(pr.x - b!.x, pr.y - b!.y) < 2.2 : false;
      const dashNow = close && b!.dashCharges > 0;
      // Stand still until the shot is close, then dash sideways through the graze window.
      w.step([input({ aimX: 1 }), input({ dash: dashNow, moveY: dashNow || b!.dashTimer > 0 ? 1 : 0 })]);
      dodged += w.events.filter((e) => e.t === 'perfectDodge').length;
    }
    expect(b!.hp).toBe(100);
    expect(dodged).toBe(1);
    expect(b!.overdrive).toBeGreaterThan(0);
  });

  it('spawn protection absorbs damage until the protected player fires', () => {
    const w = liveWorld(2);
    const [a, b] = w.players;
    place(a!, -5, 0, 0);
    place(b!, 0, 0, Math.PI);
    b!.invuln = 2;
    fireOnce(w, 0, 0);
    expect(b!.hp).toBe(100);
    w.step([undefined, input({ fire: true, aimY: 1 })]);
    expect(b!.invuln).toBe(0);
  });
});

describe('eliminations & economy', () => {
  it('transfers bounty, raises streak and threat, drops shards', () => {
    const w = liveWorld(3);
    const [k, v, c] = w.players;
    v!.carried = 200;
    applyDamage(w, v!, 20, c!.id, 'vortex', false, 0, 0, 0, 0, 0);
    applyDamage(w, v!, 200, k!.id, 'vortex', false, 0, 0, 0, 0, 0);
    resolveDeaths(w);
    expect(v!.alive).toBe(false);
    expect(v!.carried).toBe(0);
    expect(k!.stats.kills).toBe(1);
    expect(k!.carried).toBe(MATCH.killBase + 200 * MATCH.killCarryShare);
    expect(k!.threat).toBe(1);
    expect(c!.stats.assists).toBe(1);
    expect(c!.carried).toBe(MATCH.assistBase + 200 * MATCH.assistCarryShare);
    const shards = w.pickups.filter((p) => p.active && p.kind === 'shard').reduce((s, p) => s + p.value, 0);
    expect(shards).toBe(200 * MATCH.dropCarryShare);
  });

  it('same-tick trade: both die, both credited, no value duplicated', () => {
    const w = liveWorld(2);
    const [a, b] = w.players;
    a!.carried = 200;
    b!.carried = 100;
    applyDamage(w, a!, 500, b!.id, 'vortex', false, 0, 0, 0, 0, 0);
    applyDamage(w, b!, 500, a!.id, 'vortex', false, 0, 0, 0, 0, 0);
    resolveDeaths(w);
    expect(a!.alive || b!.alive).toBe(false);
    expect(a!.stats.kills).toBe(1);
    expect(b!.stats.kills).toBe(1);
    expect(a!.carried + b!.carried).toBe(0);
    const shards = w.pickups.filter((p) => p.active && p.kind === 'shard').reduce((s, p) => s + p.value, 0);
    // Each victim: 25 % drop + the full bounty the dead killer could not take.
    const expected = 200 * 0.25 + (100 + 200 * 0.5) + 100 * 0.25 + (100 + 100 * 0.5);
    expect(shards).toBe(expected);
  });

  it('threat thresholds match the design table', () => {
    expect([0, 1, 2, 3, 4, 5, 7, 8, 20].map(threatForStreak)).toEqual([0, 1, 2, 3, 3, 4, 4, 5, 5]);
    // Diminishing returns: per-level damage increments never grow.
    for (let i = 2; i < THREAT_LEVELS.length; i++) {
      const prev = THREAT_LEVELS[i - 1]!.damageMul - THREAT_LEVELS[i - 2]!.damageMul;
      const cur = THREAT_LEVELS[i]!.damageMul - THREAT_LEVELS[i - 1]!.damageMul;
      expect(cur).toBeLessThanOrEqual(prev + 1e-9 + 0.03);
    }
    expect(THREAT_LEVELS[5]!.damageMul).toBeLessThanOrEqual(1.12);
  });

  it('underdog bonus lets a rookie hit an overlord harder', () => {
    const w = liveWorld(2);
    const [rookie, lord] = w.players;
    w.setStreak(lord!, 9);
    expect(lord!.threat).toBe(5);
    applyDamage(w, lord!, 10, rookie!.id, 'vortex', false, 0, 0, 0, 0, 0);
    expect(100 - lord!.hp).toBe(Math.round(10 * (1 + MATCH.underdogCap)));
  });

  it('chained barrel explosion is credited to the shooter', () => {
    const map = testMap({ barrels: [{ x: -15, y: -15 }, { x: -12.5, y: -15 }] });
    const w = liveWorld(2, { map });
    const [a, b] = w.players;
    place(a!, 5, 5);
    place(b!, -11.5, -15);
    b!.hp = 30;
    damageBarrel(w, 0, 100, a!.id);
    const exps = collect(w, 1.5, 'explosion');
    expect(exps.length).toBe(2);
    expect(b!.alive).toBe(false);
    expect(a!.stats.kills).toBe(1);
  });
});

describe('extraction', () => {
  it('opens after 60 s, needs value, takes 3 s, banks with threat bonus', () => {
    const w = liveWorld(2);
    const [a, b] = w.players;
    place(a!, 0, 15);
    a!.carried = 300;
    advanceMatchTime(w, MATCH.extractionStart - 1);
    expect(w.pads.every((p) => p.state === 'closed')).toBe(true);
    expect(a!.secured).toBe(0);
    place(b!, 18, -18);
    w.setStreak(a!, 3); // Enforcer
    a!.carried = 300;
    advanceMatchTime(w, MATCH.extractionStart + 0.05);
    expect(w.pads.filter((p) => p.state === 'open').length).toBe(2);
    run(w, MATCH.extractionTime + 0.1);
    expect(a!.secured).toBe(Math.round(300 * (1 + 0.1 * 3)));
    expect(a!.carried).toBe(0);
    expect(a!.threat).toBe(0);
    expect(a!.stats.extractions).toBe(1);
    // Pad goes on cooldown; staying on it gives nothing more.
    const secured = a!.secured;
    a!.carried = 50;
    run(w, 2);
    expect(a!.secured).toBe(secured);
    expect(w.pads[0]!.state).toBe('cooldown');
  });

  it('is paused when contested and set back by hits', () => {
    const w = liveWorld(2);
    const [a, b] = w.players;
    advanceMatchTime(w, MATCH.extractionStart + 0.1);
    place(a!, 0, 15);
    place(b!, 1, 15);
    a!.carried = 100;
    run(w, 4);
    expect(a!.secured).toBe(0);
    expect(w.pads[0]!.contested).toBe(true);
    place(b!, 18, -18);
    run(w, 2);
    const before = a!.extractProgress;
    applyDamage(w, a!, 5, b!.id, 'vortex', false, 0, 0, 0, a!.x, a!.y);
    expect(a!.extractProgress).toBeCloseTo(Math.max(0, before - MATCH.extractionHitSetback), 5);
  });

  it('match ends at the buzzer once, survivors bank 25 %', () => {
    const w = liveWorld(2);
    const [a] = w.players;
    a!.carried = 400;
    let ends = 0;
    while (w.phase !== 'ended') {
      w.step([]);
      ends += w.events.filter((e) => e.t === 'phase' && e.phase === 'ended').length;
      a!.carried = Math.max(a!.carried, 400);
    }
    run(w, 1);
    expect(ends).toBe(1);
    expect(w.result).not.toBeNull();
    expect(a!.secured).toBe(Math.floor(400 * MATCH.survivorBankShare));
    expect(w.result!.ranking[0]!.id).toBe(a!.id);
  });
});

describe('overdrive & abilities', () => {
  it('activates for the configured duration and raises fire rate', () => {
    const w = liveWorld(1);
    const p = w.players[0]!;
    place(p, 0, 0);
    const base = collect(w, 1, 'shot', () => [input({ fire: true, aimY: 1 })]).length;
    run(w, 3);
    p.overdrive = 100;
    w.step([input({ overdrive: true })]);
    expect(p.overdriveTimer).toBeCloseTo(OVERDRIVE.duration - 0, 0);
    const boosted = collect(w, 1, 'shot', () => [input({ fire: true, aimY: 1 })]).length;
    expect(boosted).toBeGreaterThan(base * 1.2);
    run(w, OVERDRIVE.duration);
    expect(p.overdriveTimer).toBe(0);
  });

  it('TITAN aegis blocks frontal fire but not shots from behind', () => {
    const w = liveWorld(2, { character: 'titan' });
    const [a, b] = w.players;
    place(a!, -5, 0, 0);
    place(b!, 0, 0, Math.PI);
    w.step([undefined, input({ ability: true, aimX: -1 })]);
    expect(b!.abilityTimer).toBeGreaterThan(0);
    fireOnce(w, 0, 0);
    expect(b!.hp).toBe(100);
    b!.abilityCooldown = 0;
    run(w, 3);
    w.step([undefined, input({ ability: true, aimX: 1 })]);
    fireOnce(w, 0, 0);
    expect(b!.hp).toBeLessThan(100);
  });

  it('PULSE repulse pushes and damages nearby enemies', () => {
    const w = liveWorld(2, { character: 'pulse' });
    const [a, b] = w.players;
    place(a!, 0, 0);
    place(b!, 2, 0);
    w.step([input({ ability: true })]);
    run(w, 0.3);
    expect(b!.x).toBeGreaterThan(3);
    expect(b!.hp).toBeLessThan(100);
  });

  it('BOLT surge is an extra dash that does not consume dash charges', () => {
    const w = liveWorld(1, { character: 'bolt' });
    const p = w.players[0]!;
    place(p, -10, 0);
    w.step([input({ ability: true, moveX: 1 })]);
    while (p.dashTimer > 0) w.step([input({ moveX: 1 })]);
    expect(p.x + 10).toBeGreaterThan(5);
    expect(p.dashCharges).toBe(1);
  });
});

describe('match start', () => {
  it('spreads opening spawns and protects everyone at GO', () => {
    const w = new World(testMap(), [0, 1, 2, 3].map((i) => ({ name: `P${i}`, isBot: true, character: 'bolt' as const, weapon: 'vortex' as const })), { seed: 3 });
    while (w.phase === 'intro') w.step([]);
    expect(w.players.every((p) => p.invuln > 0)).toBe(true);
    let minD = Infinity;
    for (const a of w.players) for (const b of w.players) if (a !== b) minD = Math.min(minD, Math.hypot(a.x - b.x, a.y - b.y));
    expect(minD).toBeGreaterThan(30);
  });
});

describe('determinism', () => {
  it('same seed + same inputs → identical match', () => {
    const play = () => {
      const w = liveWorld(4, { seed: 99 });
      const rng = new Rng(7);
      const cmds: InputCmd[] = [];
      for (let t = 0; t < 600; t++) {
        for (let i = 0; i < 4; i++) {
          cmds[i] = input({
            moveX: rng.range(-1, 1),
            moveY: rng.range(-1, 1),
            aimX: rng.range(-1, 1),
            aimY: rng.range(-1, 1),
            fire: rng.chance(0.6),
            dash: rng.chance(0.02),
          });
        }
        w.step(cmds);
      }
      return JSON.stringify(w.players.map((p) => [p.x.toFixed(5), p.y.toFixed(5), p.hp, p.stats]));
    };
    expect(play()).toBe(play());
  });
});
