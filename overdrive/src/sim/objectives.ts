/**
 * World objects and match objectives: doors, hazards, destructibles,
 * pickups, extraction pads and scheduled dynamic events.
 */
import { circleAABBOverlap, lerp } from '../core/math';
import type { DynamicEventId, Pickup, Player } from './types';
import type { World } from './world';
import { applyDamage } from './combat';

const DOOR_SPEED = 1 / 0.3;
const CELL_RESPAWN = 12;
const CRATE_RESPAWN = 35;
const BARREL_RESPAWN = 30;
const BARREL_FUSE = 0.55;
const BARREL_CHAIN_FUSE = 0.2;
const BARREL_RADIUS = 3.6;
const BARREL_DMG_MAX = 60;
const BARREL_DMG_MIN = 18;
const BARREL_KNOCK = 11;
const SHARD_LIFETIME = 15;
const CORE_VALUE = 120;
const CORE_OVERDRIVE = 40;
const CORE_LIFETIME = 30;
const PICKUP_RADIUS = 0.6;

export function initObjectives(w: World): void {
  const map = w.map;
  map.crates.forEach((c, i) => w.crates.push({ ...c, id: i, maxHp: c.hp, alive: true, respawnAt: -1 }));
  map.barrels.forEach((b, i) => w.barrels.push({ id: i, x: b.x, y: b.y, r: 0.5, hp: 25, alive: true, fuse: -1, lastAttacker: -1, respawnAt: -1 }));
  map.doors.forEach((d, i) => w.doors.push({ ...d, id: i, open: 0, forcedOpenUntil: 0 }));
  map.hazards.forEach((h, i) => w.hazards.push({ ...h, id: i, state: 'idle', timer: 0 }));
  map.extractionPads.forEach((p, i) => w.pads.push({ id: i, x: p.x, y: p.y, state: 'closed', timer: 0, contested: false }));
  for (const c of map.cellSpots) addPickup(w, 'cell', c.x, c.y, w.cfg.match.cellValue, null, true, -1);
  for (const pod of map.weaponPods) addPickup(w, 'weapon', pod.x, pod.y, 0, pod.weapon, true, -1);

  if (!w.sandbox) {
    // Scheduled dynamic events (match seconds). Two of the three "twist"
    // events are drawn per match so consecutive matches feel different.
    const twists: DynamicEventId[] = w.rng.shuffle<DynamicEventId>(['bountyReveal', 'breach', 'overload']);
    w.scheduled.push(
      { at: 40, id: 'coreWarn', done: false },
      { at: 45, id: 'core', done: false },
      { at: 88, id: twists[0]!, done: false },
      { at: 110, id: 'coreWarn', done: false },
      { at: 115, id: 'core', done: false },
      { at: 128, id: twists[1]!, done: false },
    );
  }
}

function addPickup(w: World, kind: Pickup['kind'], x: number, y: number, value: number, weapon: Pickup['weapon'], persistent: boolean, expireAt: number): Pickup {
  // Reuse a dead temporary slot to avoid unbounded growth.
  let pk = w.pickups.find((p) => !p.persistent && !p.active);
  if (!pk) {
    pk = { id: w.nextPickupId++, kind, x, y, value, weapon, active: true, respawnAt: -1, expireAt, persistent };
    w.pickups.push(pk);
  } else {
    Object.assign(pk, { id: w.nextPickupId++, kind, x, y, value, weapon, active: true, respawnAt: -1, expireAt, persistent });
  }
  return pk;
}

export function dropShards(w: World, x: number, y: number, value: number): void {
  const count = Math.max(1, Math.min(6, Math.ceil(value / 25)));
  const per = Math.floor(value / count);
  let rest = value - per * count;
  const pos = { x: 0, y: 0 };
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + w.rng.range(-0.3, 0.3);
    const r = w.rng.range(0.7, 1.5);
    pos.x = x + Math.cos(a) * r;
    pos.y = y + Math.sin(a) * r;
    w.physics.resolveCircle(pos, 0.3);
    const v = per + (rest > 0 ? 1 : 0);
    if (rest > 0) rest--;
    addPickup(w, 'shard', pos.x, pos.y, v, null, false, w.time + SHARD_LIFETIME);
  }
  w.emit({ t: 'shardsDropped', x, y, count });
}

export function damageCrate(w: World, id: number, dmg: number, by: number): void {
  const c = w.crates[id];
  if (!c || !c.alive) return;
  c.hp -= dmg;
  if (c.hp <= 0) {
    c.alive = false;
    c.respawnAt = w.time + CRATE_RESPAWN;
    w.emit({ t: 'crateBroken', id, x: (c.minX + c.maxX) / 2, y: (c.minY + c.maxY) / 2, by });
  }
}

export function damageBarrel(w: World, id: number, dmg: number, by: number): void {
  const b = w.barrels[id];
  if (!b || !b.alive) return;
  if (by >= 0) b.lastAttacker = by;
  if (b.fuse >= 0) return;
  b.hp -= dmg;
  if (b.hp <= 0) {
    b.fuse = BARREL_FUSE;
    w.emit({ t: 'barrelFuse', id });
  }
}

function explodeBarrel(w: World, id: number): void {
  const b = w.barrels[id]!;
  b.alive = false;
  b.fuse = -1;
  b.respawnAt = w.time + BARREL_RESPAWN;
  const R = BARREL_RADIUS;
  for (const p of w.players) {
    if (!p.alive) continue;
    const dx = p.x - b.x;
    const dy = p.y - b.y;
    const d = Math.hypot(dx, dy);
    if (d > R + w.cfg.movement.radius) continue;
    if (!w.physics.lineOfSight(b.x, b.y, p.x, p.y)) continue;
    const k = Math.min(1, d / R);
    const nx = d > 1e-3 ? dx / d : 1;
    const ny = d > 1e-3 ? dy / d : 0;
    if (p.iframes <= 0 && p.invuln <= 0) {
      p.kx += nx * BARREL_KNOCK * (1 - k * 0.5);
      p.ky += ny * BARREL_KNOCK * (1 - k * 0.5);
    }
    applyDamage(w, p, lerp(BARREL_DMG_MAX, BARREL_DMG_MIN, k), b.lastAttacker, 'barrel', false, nx, ny, 0, p.x, p.y);
  }
  for (const c of w.crates) {
    if (!c.alive) continue;
    if (circleAABBOverlap(b.x, b.y, R, c)) damageCrate(w, c.id, 60, b.lastAttacker);
  }
  for (const o of w.barrels) {
    if (!o.alive || o.fuse >= 0) continue;
    if (Math.hypot(o.x - b.x, o.y - b.y) <= R) {
      o.fuse = BARREL_CHAIN_FUSE;
      o.lastAttacker = b.lastAttacker;
      w.emit({ t: 'barrelFuse', id: o.id });
    }
  }
  w.emit({ t: 'explosion', x: b.x, y: b.y, radius: R, owner: b.lastAttacker });
}

function anyPlayerOverlapsBox(w: World, box: { minX: number; minY: number; maxX: number; maxY: number }, pad = 0): boolean {
  const r = w.cfg.movement.radius + pad;
  for (const p of w.players) if (p.alive && circleAABBOverlap(p.x, p.y, r, box)) return true;
  return false;
}

// ------------------------------------------------------------------ update
export function updateObjectives(w: World, dt: number): void {
  updateDoors(w, dt);
  updateDestructibles(w, dt);
  if (w.phase !== 'live') return;
  updateHazards(w, dt);
  updatePickups(w);
  updatePads(w, dt);
  updateSchedule(w);
}

function updateDoors(w: World, dt: number): void {
  for (const d of w.doors) {
    const cx = (d.minX + d.maxX) / 2;
    const cy = (d.minY + d.maxY) / 2;
    let want = w.time < d.forcedOpenUntil;
    if (d.mode === 'auto' && !want) {
      for (const p of w.players) {
        if (!p.alive) continue;
        const dx = p.x - cx;
        const dy = p.y - cy;
        if (dx * dx + dy * dy < 2.7 * 2.7) {
          want = true;
          break;
        }
      }
    }
    // Never close on top of someone.
    if (!want && d.open > 0 && anyPlayerOverlapsBox(w, d, 0.05)) want = true;
    const before = d.open >= 0.6;
    d.open = want ? Math.min(1, d.open + dt * DOOR_SPEED) : Math.max(0, d.open - dt * DOOR_SPEED);
    const after = d.open >= 0.6;
    if (before !== after) w.emit({ t: 'door', id: d.id, open: after });
  }
}

function updateDestructibles(w: World, dt: number): void {
  for (const b of w.barrels) {
    if (b.alive && b.fuse >= 0) {
      b.fuse -= dt;
      if (b.fuse <= 0) explodeBarrel(w, b.id);
    } else if (!b.alive && b.respawnAt > 0 && w.time >= b.respawnAt) {
      if (anyPlayerOverlapsBox(w, { minX: b.x - b.r, minY: b.y - b.r, maxX: b.x + b.r, maxY: b.y + b.r })) {
        b.respawnAt = w.time + 2;
      } else {
        b.alive = true;
        b.hp = 25;
        b.lastAttacker = -1;
        b.respawnAt = -1;
        w.emit({ t: 'barrelRespawn', id: b.id });
      }
    }
  }
  for (const c of w.crates) {
    if (c.alive || c.respawnAt < 0 || w.time < c.respawnAt) continue;
    if (anyPlayerOverlapsBox(w, c)) {
      c.respawnAt = w.time + 2;
      continue;
    }
    c.alive = true;
    c.hp = c.maxHp;
    c.respawnAt = -1;
    w.emit({ t: 'crateRespawn', id: c.id });
  }
}

function updateHazards(w: World, dt: number): void {
  if (w.matchTime >= 20 && w.hazardMode === 'off') w.hazardMode = 'normal';
  if (w.hazardMode === 'overload' && w.time >= w.overloadUntil) {
    w.hazardMode = 'normal';
    w.emit({ t: 'dynamicEvent', id: 'overload', phase: 'end' });
  }
  if (w.hazardMode === 'off') return;
  const overload = w.hazardMode === 'overload';
  const idleT = overload ? 3 : 14;
  const warnT = overload ? 1 : 1.5;
  const activeT = overload ? 2.5 : 3;
  for (const h of w.hazards) {
    h.timer -= dt;
    if (h.timer > 0) {
      if (h.state === 'active') damageInHazard(w, h, dt);
      continue;
    }
    if (h.state === 'idle') {
      h.state = 'warn';
      h.timer = warnT;
    } else if (h.state === 'warn') {
      h.state = 'active';
      h.timer = activeT;
      for (const p of w.players) p.hazardTick = 0;
    } else {
      h.state = 'idle';
      h.timer = idleT;
    }
    w.emit({ t: 'hazard', id: h.id, state: h.state });
  }
}

function damageInHazard(w: World, h: { minX: number; minY: number; maxX: number; maxY: number; dps: number }, dt: number): void {
  for (const p of w.players) {
    if (!p.alive || !circleAABBOverlap(p.x, p.y, w.cfg.movement.radius * 0.6, h)) continue;
    p.hazardTick -= dt;
    if (p.hazardTick <= 0) {
      p.hazardTick = 0.25;
      applyDamage(w, p, h.dps * 0.25, -1, 'hazard', false, 0, 0, 0, p.x, p.y);
    }
  }
}

function updatePickups(w: World): void {
  const r = w.cfg.movement.radius + PICKUP_RADIUS;
  const r2 = r * r;
  for (const pk of w.pickups) {
    if (!pk.active) {
      if (pk.persistent && pk.respawnAt > 0 && w.time >= pk.respawnAt) {
        pk.active = true;
        pk.respawnAt = -1;
      }
      continue;
    }
    if (pk.expireAt > 0 && w.time >= pk.expireAt) {
      pk.active = false;
      if (pk.kind === 'core') w.emit({ t: 'dynamicEvent', id: 'core', phase: 'end' });
      continue;
    }
    if (pk.kind === 'weapon') continue;
    for (const p of w.players) {
      if (!p.alive) continue;
      const dx = p.x - pk.x;
      const dy = p.y - pk.y;
      if (dx * dx + dy * dy > r2) continue;
      collect(w, p, pk);
      break;
    }
  }
}

function collect(w: World, p: Player, pk: Pickup): void {
  pk.active = false;
  const od = w.cfg.overdrive;
  if (pk.kind === 'cell') {
    p.carried += pk.value;
    p.stats.cellsCollected++;
    w.gainOverdrive(p, od.gainCell);
    pk.respawnAt = w.time + CELL_RESPAWN;
  } else if (pk.kind === 'shard') {
    p.carried += pk.value;
    w.gainOverdrive(p, 3);
  } else if (pk.kind === 'core') {
    p.carried += pk.value;
    p.hp = w.cfg.match.maxHp;
    w.gainOverdrive(p, CORE_OVERDRIVE);
    w.emit({ t: 'dynamicEvent', id: 'core', phase: 'end', x: pk.x, y: pk.y });
  }
  w.trackBounty(p);
  w.emit({ t: 'pickup', p: p.id, kind: pk.kind, value: pk.value, x: pk.x, y: pk.y });
}

// ------------------------------------------------------------------ extraction
export function extractionDuration(w: World): number {
  return w.finalCall ? w.cfg.match.finalCallExtractionTime : w.cfg.match.extractionTime;
}

function updatePads(w: World, dt: number): void {
  const m = w.cfg.match;
  if (!w.extractionOnline && w.matchTime >= m.extractionStart) {
    w.extractionOnline = true;
    w.emit({ t: 'dynamicEvent', id: 'extractionOnline', phase: 'start' });
  }
  if (!w.finalCall && w.timeLeft <= m.finalCallAt) {
    w.finalCall = true;
    w.emit({ t: 'dynamicEvent', id: 'finalCall', phase: 'start' });
  }
  if (!w.extractionOnline) return;

  for (const pad of w.pads) {
    if (pad.state === 'cooldown') {
      pad.timer -= dt;
      if (pad.timer <= 0) pad.state = 'closed';
    }
  }
  const target = w.finalCall ? w.pads.length : m.extractionZonesOpen;
  let open = w.pads.filter((p) => p.state === 'open').length;
  while (open < target) {
    const closed = w.pads.filter((p) => p.state === 'closed');
    if (closed.length === 0) break;
    // Spread pads out: prefer the closed pad farthest from currently open ones.
    let best = closed[0]!;
    let bestScore = -Infinity;
    for (const c of closed) {
      let minD = 100;
      for (const o of w.pads) if (o.state === 'open') minD = Math.min(minD, Math.hypot(o.x - c.x, o.y - c.y));
      const score = minD + w.rng.range(0, 8);
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }
    best.state = 'open';
    open++;
    w.emit({ t: 'padOpen', pad: best.id });
  }

  const R2 = m.extractionRadius * m.extractionRadius;
  for (const pad of w.pads) {
    if (pad.state !== 'open') {
      pad.contested = false;
      continue;
    }
    let n = 0;
    for (const p of w.players) {
      if (!p.alive) continue;
      const dx = p.x - pad.x;
      const dy = p.y - pad.y;
      if (dx * dx + dy * dy <= R2) n++;
    }
    pad.contested = n >= 2;
  }

  const need = extractionDuration(w);
  for (const p of w.players) {
    let inPad = -1;
    if (p.alive) {
      for (const pad of w.pads) {
        if (pad.state !== 'open') continue;
        const dx = p.x - pad.x;
        const dy = p.y - pad.y;
        if (dx * dx + dy * dy <= R2) {
          inPad = pad.id;
          break;
        }
      }
    }
    if (p.extractPad >= 0 && inPad !== p.extractPad) {
      w.emit({ t: 'extractCancel', p: p.id, pad: p.extractPad });
      p.extractPad = -1;
      p.extractProgress = 0;
    }
    if (p.extractPad < 0 && inPad >= 0 && p.carried > 0) {
      p.extractPad = inPad;
      p.extractProgress = 0;
      w.emit({ t: 'extractStart', p: p.id, pad: inPad });
    }
    if (p.extractPad >= 0) {
      const pad = w.pads[p.extractPad]!;
      if (!pad.contested) p.extractProgress += dt;
      if (p.extractProgress >= need) completeExtraction(w, p);
    }
  }
}

function completeExtraction(w: World, p: Player): void {
  const m = w.cfg.match;
  const padId = p.extractPad;
  const pad = w.pads[padId]!;
  const amount = Math.round(p.carried * (1 + m.extractionThreatBonus * p.threat));
  p.secured += amount;
  p.stats.extractions++;
  p.stats.bestExtraction = Math.max(p.stats.bestExtraction, amount);
  p.carried = 0;
  p.extractPad = -1;
  p.extractProgress = 0;
  w.setStreak(p, 0);
  w.gainOverdrive(p, 10);
  pad.state = 'cooldown';
  pad.timer = m.extractionCooldown;
  pad.contested = false;
  if (w.timeLeft <= 5) w.highlights.push({ type: 'lastSecondExtraction', player: p.id, time: w.matchTime, x: pad.x, y: pad.y, value: amount });
  if (amount >= 400) w.highlights.push({ type: 'bigExtraction', player: p.id, time: w.matchTime, x: pad.x, y: pad.y, value: amount });
  w.emit({ t: 'extractDone', p: p.id, pad: padId, amount });
  w.emit({ t: 'padClose', pad: padId });
  for (const o of w.players) {
    if (o.extractPad === padId) {
      w.emit({ t: 'extractCancel', p: o.id, pad: padId });
      o.extractPad = -1;
      o.extractProgress = 0;
    }
  }
}

// ------------------------------------------------------------------ dynamic events
function updateSchedule(w: World): void {
  for (const s of w.scheduled) {
    if (s.done || w.matchTime < s.at) continue;
    s.done = true;
    switch (s.id) {
      case 'coreWarn': {
        // Pick the landing spot now so the warning can show where it lands.
        const spot = w.rng.pick(w.map.coreDrops);
        w.pendingCore = spot;
        w.emit({ t: 'dynamicEvent', id: 'core', phase: 'warn', x: spot.x, y: spot.y });
        break;
      }
      case 'core': {
        const spot = w.pendingCore ?? w.map.coreDrops[0]!;
        w.pendingCore = null;
        addPickup(w, 'core', spot.x, spot.y, CORE_VALUE, null, false, w.time + CORE_LIFETIME);
        w.emit({ t: 'dynamicEvent', id: 'core', phase: 'start', x: spot.x, y: spot.y });
        break;
      }
      case 'bountyReveal': {
        const ranked = w.players.filter((p) => p.alive && p.carried > 0).sort((a, b) => w.bountyOf(b) - w.bountyOf(a)).slice(0, 3);
        for (const p of ranked) {
          p.revealedUntil = Math.max(p.revealedUntil, w.time + 10);
          w.emit({ t: 'reveal', p: p.id, x: p.x, y: p.y });
        }
        w.bountyRevealUntil = w.time + 10;
        w.emit({ t: 'dynamicEvent', id: 'bountyReveal', phase: 'start' });
        break;
      }
      case 'breach': {
        for (const d of w.doors) if (d.mode === 'shutter') d.forcedOpenUntil = w.time + 25;
        w.emit({ t: 'dynamicEvent', id: 'breach', phase: 'start' });
        break;
      }
      case 'overload': {
        w.hazardMode = 'overload';
        w.overloadUntil = w.time + 20;
        for (const h of w.hazards) {
          h.state = 'idle';
          h.timer = 0.5;
        }
        w.emit({ t: 'dynamicEvent', id: 'overload', phase: 'start' });
        break;
      }
      default:
        break;
    }
  }
}
