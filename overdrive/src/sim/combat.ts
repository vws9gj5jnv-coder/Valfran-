/**
 * Weapons, projectiles, damage and elimination resolution.
 *
 * Damage is applied immediately but deaths are queued and resolved once per
 * phase, so trades in the same tick are order-independent (both players die,
 * both get the kill, see resolveDeaths).
 */
import { DEG, segmentCircle } from '../core/math';
import { CHARACTERS } from '../config/characters';
import { THREAT_LEVELS } from '../config/balance';
import { WEAPONS, type WeaponDef } from '../config/weapons';
import type { RayHit } from './physics';
import type { DamageSource, InputCmd, Player, Projectile } from './types';
import type { World } from './world';
import { damageBarrel, damageCrate, dropShards } from './objectives';

export interface PendingDeath {
  victim: number;
  killer: number;
  source: DamageSource;
}

const hit: RayHit = { t: 1, kind: 'none', index: -1, nx: 0, ny: 0 };
/** Extra radius around a dashing player inside which a passing shot counts as dodged. */
const DODGE_GRAZE = 0.6;

// ------------------------------------------------------------------ weapon
export function updateWeapon(w: World, p: Player, inp: InputCmd, dt: number): void {
  const def = WEAPONS[p.weapon];
  const od = p.overdriveTimer > 0;
  const rateMul = od ? w.cfg.overdrive.fireRateMul : 1;
  if (p.fireCooldown > 0) p.fireCooldown -= dt;
  if (p.overheat > 0) {
    p.overheat -= dt;
    if (p.overheat <= 0) {
      p.overheat = 0;
      p.heat = 0.4;
    }
  } else if (w.time - p.lastShotAt > def.coolDelay) {
    p.heat = Math.max(0, p.heat - def.coolPerSec * (od ? 2 : 1) * dt);
  }

  const live = w.phase === 'live';
  const wantFire = inp.fire && live;
  p.firing = false;

  if (def.charge) {
    if (wantFire && p.fireCooldown <= 0) {
      if (p.charge < 0) {
        p.charge = 0;
        w.emit({ t: 'chargeStart', p: p.id });
      } else {
        p.charge += dt * rateMul;
      }
      p.firing = true;
    } else if (p.charge >= 0 && !wantFire && p.dashTimer <= 0) {
      releaseCharge(w, p, def, rateMul);
    }
    return;
  }

  if (!wantFire) return;
  p.firing = true;
  if (p.dashTimer > 0 || p.overheat > 0 || p.fireCooldown > 0) return;
  fireProjectiles(w, p, def);
  p.fireCooldown = Math.max(p.fireCooldown, -dt) + def.fireInterval / rateMul;
}

function spreadFor(w: World, p: Player, def: WeaponDef): number {
  const speed = Math.hypot(p.vx, p.vy) / w.cfg.movement.maxSpeed;
  let spread = def.spreadDeg + def.moveSpreadDeg * Math.min(1, speed);
  if (def.dashBonus && w.time - p.lastDashEndAt <= def.dashBonus.window) spread *= def.dashBonus.spreadMul;
  return spread * DEG;
}

function fireProjectiles(w: World, p: Player, def: WeaponDef): void {
  const spread = spreadFor(w, p, def);
  const boosted = !!def.dashBonus && w.time - p.lastDashEndAt <= def.dashBonus.window;
  const dmgMul = boosted && def.dashBonus ? def.dashBonus.damageMul : 1;
  p.shotSeq++;
  for (let i = 0; i < def.pellets; i++) {
    let a = p.aim;
    if (def.pellets > 1) {
      const step = spread / def.pellets;
      a += -spread / 2 + step * (i + 0.5) + w.rng.range(-step * 0.35, step * 0.35);
    } else {
      a += w.rng.range(-spread / 2, spread / 2);
    }
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    const pr = w.allocProjectile();
    pr.owner = p.id;
    pr.weapon = def.id;
    pr.x = pr.prevX = p.x + dx * 0.3;
    pr.y = pr.prevY = p.y + dy * 0.3;
    pr.vx = dx * def.projectileSpeed;
    pr.vy = dy * def.projectileSpeed;
    pr.radius = def.projectileRadius;
    pr.damage = def.damage * dmgMul;
    pr.traveled = 0;
    pr.range = def.range;
    pr.dashBoosted = boosted;
    pr.shot = p.shotSeq;
  }
  p.stats.shotsFired++;
  p.lastShotAt = w.time;
  p.invuln = 0;
  const od = p.overdriveTimer > 0;
  if (def.heatPerShot > 0) {
    p.heat += def.heatPerShot * (od ? 0.5 : 1);
    if (p.heat >= 1) {
      p.heat = 1;
      if (!od) {
        p.overheat = def.overheatLock;
        w.emit({ t: 'overheat', p: p.id });
      } else {
        p.heat = 0.95;
      }
    }
  }
  if (def.selfRecoil > 0) {
    p.kx -= Math.cos(p.aim) * def.selfRecoil;
    p.ky -= Math.sin(p.aim) * def.selfRecoil;
  }
  w.emit({ t: 'shot', p: p.id, weapon: def.id, x: p.x, y: p.y, dx: Math.cos(p.aim), dy: Math.sin(p.aim), boosted });
}

function releaseCharge(w: World, p: Player, def: WeaponDef, rateMul: number): void {
  const ch = def.charge!;
  const held = p.charge;
  p.charge = -1;
  const frac = Math.min(1, held / ch.time);
  if (frac < ch.minFrac) return; // fizzle: tap too short, no cooldown
  const perfect = held >= ch.time && held <= ch.time + ch.perfectWindow;
  const k = (frac - ch.minFrac) / (1 - ch.minFrac);
  let damage = ch.minDamage + (def.damage - ch.minDamage) * k;
  const crit = perfect && def.crit.type === 'perfectCharge';
  if (crit) damage *= def.crit.mult;
  const spread = spreadFor(w, p, def);
  const a = p.aim + w.rng.range(-spread / 2, spread / 2);
  const dx = Math.cos(a);
  const dy = Math.sin(a);
  p.shotSeq++;
  p.stats.shotsFired++;
  p.lastShotAt = w.time;
  p.invuln = 0;
  p.fireCooldown = def.fireInterval / rateMul;

  const x0 = p.x;
  const y0 = p.y;
  w.physics.raycast(x0, y0, dx * def.range, dy * def.range, 0.05, hit);
  const wallT = hit.t;
  const wallKind = hit.kind;
  const wallIndex = hit.index;
  const wallNx = hit.nx;
  const wallNy = hit.ny;

  // Collect player intersections before the wall, nearest first.
  const cand: { pl: Player; t: number }[] = [];
  const pr = w.cfg.movement.radius + def.projectileRadius;
  for (const o of w.players) {
    if (o === p || !o.alive) continue;
    const t = segmentCircle(x0, y0, dx * def.range, dy * def.range, o.x, o.y, pr);
    if (t >= 0 && t < wallT) cand.push({ pl: o, t });
  }
  cand.sort((a1, b1) => a1.t - b1.t);
  let endT = wallT;
  let pierce = def.pierce;
  let stoppedByPlayer = false;
  for (const c of cand) {
    const o = c.pl;
    const hx = x0 + dx * def.range * c.t;
    const hy = y0 + dy * def.range * c.t;
    if (o.iframes > 0) {
      registerDodge(w, o);
      continue;
    }
    if (shieldBlocks(o, dx, dy)) {
      w.emit({ t: 'blocked', p: o.id, x: hx, y: hy });
      endT = c.t;
      stoppedByPlayer = true;
      break;
    }
    if (o.invuln > 0) {
      w.emit({ t: 'spawnShield', p: o.id, x: hx, y: hy });
      endT = c.t;
      stoppedByPlayer = true;
      break;
    }
    registerHit(p);
    applyDamage(w, o, damage, p.id, def.id, crit, dx, dy, def.knockback, hx, hy);
    if (pierce <= 0) {
      endT = c.t;
      stoppedByPlayer = true;
      break;
    }
    pierce--;
    damage *= def.pierceFalloff;
  }
  if (!stoppedByPlayer && wallKind !== 'none') {
    const ix = x0 + dx * def.range * wallT;
    const iy = y0 + dy * def.range * wallT;
    if (wallKind === 'crate') damageCrate(w, wallIndex, damage, p.id);
    else if (wallKind === 'barrel') damageBarrel(w, wallIndex, damage, p.id);
    w.emit({ t: 'impact', x: ix, y: iy, nx: wallNx, ny: wallNy, weapon: def.id, target: wallKind === 'crate' ? 'crate' : wallKind === 'barrel' ? 'barrel' : 'wall' });
  }
  if (def.selfRecoil > 0) {
    p.kx -= dx * def.selfRecoil;
    p.ky -= dy * def.selfRecoil;
  }
  w.emit({
    t: 'rail',
    p: p.id,
    x0,
    y0,
    x1: x0 + dx * def.range * endT,
    y1: y0 + dy * def.range * endT,
    charge: frac,
    perfect,
  });
}

function registerHit(p: Player): void {
  if (p.lastHitShot !== p.shotSeq) {
    p.lastHitShot = p.shotSeq;
    p.stats.shotsHit++;
  }
}

function registerDodge(w: World, o: Player): void {
  if (o.dodgedThisDash) return;
  o.dodgedThisDash = true;
  o.stats.perfectDodges++;
  w.gainOverdrive(o, w.cfg.overdrive.gainPerfectDodge);
  w.emit({ t: 'perfectDodge', p: o.id, x: o.x, y: o.y });
}

/** TITAN aegis: blocks hits coming from inside the frontal arc. */
export function shieldBlocks(o: Player, dirX: number, dirY: number): boolean {
  const ch = CHARACTERS[o.character];
  if (!ch.aegis || o.abilityTimer <= 0) return false;
  // Incoming direction from the target's point of view is -dir.
  const fx = Math.cos(o.aim);
  const fy = Math.sin(o.aim);
  const dot = -(dirX * fx + dirY * fy);
  return dot >= Math.cos((ch.aegis.arcDeg * DEG) / 2);
}

// ------------------------------------------------------------------ projectiles
export function updateProjectiles(w: World, dt: number): void {
  const pr2 = w.cfg.movement.radius;
  for (const pr of w.projectiles) {
    if (!pr.active) continue;
    pr.prevX = pr.x;
    pr.prevY = pr.y;
    let sx = pr.vx * dt;
    let sy = pr.vy * dt;
    let stepLen = Math.hypot(sx, sy);
    const remaining = pr.range - pr.traveled;
    let expires = false;
    if (stepLen >= remaining) {
      const k = remaining / stepLen;
      sx *= k;
      sy *= k;
      stepLen = remaining;
      expires = true;
    }
    w.physics.raycast(pr.x, pr.y, sx, sy, pr.radius, hit);
    let bestT = hit.t;
    let target: Player | null = null;
    for (const o of w.players) {
      if (o.id === pr.owner || !o.alive) continue;
      if (o.iframes > 0) {
        // Near-miss window: a shot grazing a dashing player counts as a perfect dodge.
        const td = segmentCircle(pr.x, pr.y, sx, sy, o.x, o.y, pr2 + pr.radius + DODGE_GRAZE);
        if (td >= 0 && td < bestT) registerDodge(w, o);
        continue;
      }
      const t = segmentCircle(pr.x, pr.y, sx, sy, o.x, o.y, pr2 + pr.radius);
      if (t < 0 || t >= bestT) continue;
      bestT = t;
      target = o;
    }
    const hx = pr.x + sx * bestT;
    const hy = pr.y + sy * bestT;
    if (target) {
      const l = stepLen || 1;
      const dx = sx / l;
      const dy = sy / l;
      if (shieldBlocks(target, dx, dy)) {
        w.emit({ t: 'blocked', p: target.id, x: hx, y: hy });
      } else if (target.invuln > 0) {
        w.emit({ t: 'spawnShield', p: target.id, x: hx, y: hy });
      } else {
        const owner = w.players[pr.owner];
        const def = WEAPONS[pr.weapon];
        const traveled = pr.traveled + stepLen * bestT;
        let dmg = pr.damage * falloff(def, traveled);
        const crit = isCrit(def, target, dx, dy, traveled);
        if (crit) dmg *= def.crit.mult;
        if (owner) registerHit(owner);
        applyDamage(w, target, dmg, pr.owner, pr.weapon, crit, dx, dy, def.knockback, hx, hy);
      }
      deactivate(pr, hx, hy);
      continue;
    }
    if (hit.kind !== 'none') {
      const dmg = pr.damage * falloff(WEAPONS[pr.weapon], pr.traveled + stepLen * bestT);
      if (hit.kind === 'crate') damageCrate(w, hit.index, dmg, pr.owner);
      else if (hit.kind === 'barrel') damageBarrel(w, hit.index, dmg, pr.owner);
      w.emit({
        t: 'impact',
        x: hx,
        y: hy,
        nx: hit.nx,
        ny: hit.ny,
        weapon: pr.weapon,
        target: hit.kind === 'crate' ? 'crate' : hit.kind === 'barrel' ? 'barrel' : 'wall',
      });
      deactivate(pr, hx, hy);
      continue;
    }
    pr.x += sx;
    pr.y += sy;
    pr.traveled += stepLen;
    if (expires) pr.active = false;
  }
}

function deactivate(pr: Projectile, x: number, y: number): void {
  pr.x = x;
  pr.y = y;
  pr.active = false;
}

export function falloff(def: WeaponDef, traveled: number): number {
  if (traveled <= def.falloffStart) return 1;
  const k = Math.min(1, (traveled - def.falloffStart) / Math.max(0.001, def.range - def.falloffStart));
  return 1 + (def.falloffMin - 1) * k;
}

export function isCrit(def: WeaponDef, target: Player, dx: number, dy: number, traveled: number): boolean {
  const c = def.crit;
  if (c.type === 'back') {
    // Projectile travelling the same way the target faces = it hits their back.
    const dot = dx * Math.cos(target.aim) + dy * Math.sin(target.aim);
    return dot >= Math.cos((c.arcDeg * DEG) / 2);
  }
  if (c.type === 'pointBlank') return traveled <= c.range;
  return false;
}

// ------------------------------------------------------------------ damage
export function damageMultiplier(w: World, attacker: Player, target: Player): number {
  let mul = THREAT_LEVELS[attacker.threat]!.damageMul;
  if (attacker.threat < target.threat) {
    const m = w.cfg.match;
    mul *= 1 + Math.min(m.underdogCap, (target.threat - attacker.threat) * m.underdogPerLevel);
  }
  return mul;
}

/**
 * Applies damage and queues a death if lethal. Returns damage actually dealt.
 * attacker = -1 for environmental damage.
 */
export function applyDamage(
  w: World,
  target: Player,
  amount: number,
  attacker: number,
  source: DamageSource,
  crit: boolean,
  dirX: number,
  dirY: number,
  knockback: number,
  hx: number,
  hy: number,
): number {
  if (!target.alive || target.pendingDeath) return 0;
  if (target.invuln > 0) return 0;
  if (target.iframes > 0 && source !== 'hazard') return 0;
  const a = attacker >= 0 && attacker !== target.id ? w.players[attacker] : undefined;
  let dmg = amount;
  if (a) dmg *= damageMultiplier(w, a, target);
  dmg = Math.max(1, Math.round(dmg));
  target.hp -= dmg;
  target.lastDamageAt = w.time;
  target.stats.damageTaken += dmg;
  if (a) {
    let rec = target.damageLog.find((r) => r.attacker === a.id);
    if (!rec) {
      rec = { attacker: a.id, amount: 0, time: w.time };
      target.damageLog.push(rec);
    }
    rec.amount += dmg;
    rec.time = w.time;
    a.stats.damageDealt += dmg;
    const perDmg = source === 'repulse' || source === 'barrel' || source === 'hazard' ? 0.08 : WEAPONS[source].overdrivePerDamage;
    w.gainOverdrive(a, dmg * perDmg);
  }
  if (knockback > 0) {
    target.kx += dirX * knockback;
    target.ky += dirY * knockback;
  }
  if (target.extractPad >= 0) target.extractProgress = Math.max(0, target.extractProgress - w.cfg.match.extractionHitSetback);
  w.emit({ t: 'hit', target: target.id, attacker, amount: dmg, crit, x: hx, y: hy, dx: dirX, dy: dirY, source });
  if (target.hp <= 0) {
    target.hp = 0;
    target.pendingDeath = true;
    let killer = a ? a.id : -1;
    if (killer < 0) {
      // Environmental / self damage: credit the most recent attacker in the window.
      let best: { attacker: number; time: number } | null = null;
      for (const r of target.damageLog) {
        if (r.attacker !== target.id && w.time - r.time <= w.cfg.match.creditWindow && (!best || r.time > best.time)) best = r;
      }
      if (best) killer = best.attacker;
    }
    w.pendingDeaths.push({ victim: target.id, killer, source });
  }
  return dmg;
}

/**
 * Resolves queued deaths. Values are snapshotted first so that trades in the
 * same tick never depend on processing order and never duplicate rewards.
 */
export function resolveDeaths(w: World): void {
  if (w.pendingDeaths.length === 0) return;
  const m = w.cfg.match;
  const od = w.cfg.overdrive;
  const queue = w.pendingDeaths;
  w.pendingDeaths = [];
  const dying = new Set(queue.map((d) => d.victim));
  const snap = queue.map((d) => {
    const v = w.players[d.victim]!;
    return {
      ...d,
      carried: v.carried,
      threat: v.threat,
      x: v.x,
      y: v.y,
      log: v.damageLog.slice(),
      killerThreat: d.killer >= 0 ? w.players[d.killer]!.threat : 0,
    };
  });
  for (const s of snap) w.killPlayer(w.players[s.victim]!);

  for (const s of snap) {
    const victim = w.players[s.victim]!;
    const bounty = m.killBase + Math.floor(s.carried * m.killCarryShare) + THREAT_LEVELS[s.threat]!.bountyBonus;
    let dropped = Math.floor(s.carried * m.dropCarryShare);
    const assists: number[] = [];
    let killerStreak = 0;
    if (s.killer >= 0 && s.killer !== s.victim) {
      const k = w.players[s.killer]!;
      k.stats.kills++;
      w.killLog.push(s.source);
      if (k.stats.firstKillAt < 0) k.stats.firstKillAt = w.matchTime;
      if (s.threat >= s.killerThreat + 2) k.stats.giantSlayer++;
      if (dying.has(k.id)) {
        // Trade: nobody profits, the value goes back into the arena.
        dropped += bounty;
      } else {
        k.carried += bounty;
        w.setStreak(k, k.streak + 1);
        w.gainOverdrive(k, od.gainKill + s.threat * 3);
        // Highlights
        k.multi = w.time - k.lastKillAt <= 3 ? k.multi + 1 : 1;
        k.lastKillAt = w.time;
        if (k.multi >= 2) w.highlights.push({ type: 'multiKill', player: k.id, time: w.matchTime, x: s.x, y: s.y, value: k.multi });
        if (k.hp <= 15) w.highlights.push({ type: 'clutchKill', player: k.id, time: w.matchTime, x: s.x, y: s.y, value: Math.round(k.hp) });
      }
      if (s.threat >= 4) w.highlights.push({ type: 'overlordDown', player: k.id, time: w.matchTime, x: s.x, y: s.y, value: s.threat });
      killerStreak = k.streak;
    }
    for (const r of s.log) {
      if (r.attacker === s.killer || r.attacker === s.victim) continue;
      if (w.time - r.time > m.assistWindow) continue;
      const a = w.players[r.attacker];
      if (!a) continue;
      a.stats.assists++;
      assists.push(a.id);
      if (!dying.has(a.id) && a.alive) {
        const value = m.assistBase + Math.floor(s.carried * m.assistCarryShare);
        a.carried += value;
        w.trackBounty(a);
        w.gainOverdrive(a, od.gainAssist);
        w.emit({ t: 'assist', p: a.id, victim: s.victim, value });
      }
    }
    if (dropped > 0) dropShards(w, s.x, s.y, dropped);
    victim.damageLog.length = 0;
    w.emit({
      t: 'kill',
      killer: s.killer,
      victim: s.victim,
      source: s.source,
      bounty,
      assists,
      x: s.x,
      y: s.y,
      victimThreat: s.threat,
      killerStreak,
    });
  }
}
