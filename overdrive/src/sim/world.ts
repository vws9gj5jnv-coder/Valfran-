/**
 * Authoritative match simulation.
 *
 * Pure TypeScript, no DOM / renderer dependency: the same code runs in the
 * browser (offline bots, client-side prediction) and on a Node server.
 * Deterministic for a given seed + input stream.
 *
 * Tick order (see docs/TDD.md §Simulation):
 *   phase → players (timers, aim, actions, movement, weapon) → separation →
 *   projectiles → deaths → world objects → pickups → extraction → events → end check
 */
import { Rng } from '../core/rng';
import { clamp } from '../core/math';
import { CHARACTERS } from '../config/characters';
import { THREAT_LEVELS, threatForStreak, defaultWorldConfig, type WorldConfig } from '../config/balance';
import { WEAPONS } from '../config/weapons';
import type { MapDef } from '../config/maps/types';
import { Physics } from './physics';
import {
  emptyInput,
  emptyStats,
  type Barrel,
  type Crate,
  type DamageSource,
  type Door,
  type DynamicEventId,
  type ExtractionPad,
  type Hazard,
  type Highlight,
  type InputCmd,
  type MatchPhase,
  type Pickup,
  type Player,
  type PlayerSetup,
  type Projectile,
  type SimEvent,
} from './types';
import { applyDamage, resolveDeaths, updateProjectiles, updateWeapon, type PendingDeath } from './combat';
import { updateObjectives, initObjectives } from './objectives';
import { buildResult, type MatchResult } from './results';

export interface WorldOptions {
  seed: number;
  config?: WorldConfig;
  /** Disable the timed match flow (training sandbox). */
  sandbox?: boolean;
}

const PROJECTILE_POOL = 320;

export class World {
  readonly map: MapDef;
  readonly cfg: WorldConfig;
  readonly rng: Rng;
  readonly physics: Physics;
  readonly dt: number;
  readonly seed: number;
  readonly sandbox: boolean;
  readonly matchId: string;

  tick = 0;
  /** Total simulated seconds. */
  time = 0;
  /** Seconds of live play (drives the match clock and scheduled events). */
  matchTime = 0;
  phase: MatchPhase = 'intro';
  introLeft: number;

  players: Player[] = [];
  projectiles: Projectile[] = [];
  pickups: Pickup[] = [];
  crates: Crate[] = [];
  barrels: Barrel[] = [];
  doors: Door[] = [];
  hazards: Hazard[] = [];
  pads: ExtractionPad[] = [];

  events: SimEvent[] = [];
  highlights: Highlight[] = [];
  pendingDeaths: PendingDeath[] = [];
  /** Damage source of every credited kill (telemetry / balance). */
  killLog: DamageSource[] = [];

  // Objective / event state (managed by objectives.ts)
  extractionOnline = false;
  finalCall = false;
  hazardMode: 'off' | 'normal' | 'overload' = 'off';
  overloadUntil = 0;
  bountyRevealUntil = 0;
  scheduled: { at: number; id: DynamicEventId | 'coreWarn'; done: boolean }[] = [];
  pendingCore: { x: number; y: number } | null = null;

  result: MatchResult | null = null;

  private nextProjectileId = 1;
  nextPickupId = 1;
  private lastCountdown = -1;

  constructor(map: MapDef, setups: PlayerSetup[], opts: WorldOptions) {
    this.map = map;
    this.cfg = opts.config ?? defaultWorldConfig();
    this.seed = opts.seed;
    this.rng = new Rng(opts.seed);
    this.sandbox = !!opts.sandbox;
    this.dt = 1 / this.cfg.tickRate;
    this.introLeft = this.sandbox ? 0 : this.cfg.match.introDuration;
    if (this.sandbox) this.phase = 'live';
    this.matchId = `m-${opts.seed.toString(36)}-${setups.length}`;
    this.physics = new Physics(map.halfW, map.halfH, map.walls, map.pillars);

    for (let i = 0; i < PROJECTILE_POOL; i++) this.projectiles.push(this.blankProjectile());
    initObjectives(this);
    this.physics.crates = this.crates;
    this.physics.barrels = this.barrels;
    this.physics.doors = this.doors;

    const spawnOrder = this.initialSpawnOrder(setups.length);
    setups.forEach((s, i) => {
      const sp = map.spawns[spawnOrder[i % spawnOrder.length]!]!;
      this.players.push(this.makePlayer(i, s, sp.x, sp.y));
    });
  }

  /**
   * Farthest-point sampling over spawn points so the opening positions are
   * as spread out as possible (no unfair kill in the first seconds).
   */
  private initialSpawnOrder(n: number): number[] {
    const sp = this.map.spawns;
    const order: number[] = [this.rng.int(0, sp.length - 1)];
    while (order.length < Math.min(n, sp.length)) {
      let best = -1;
      let bestD = -1;
      for (let i = 0; i < sp.length; i++) {
        if (order.includes(i)) continue;
        let minD = Infinity;
        for (const j of order) minD = Math.min(minD, Math.hypot(sp[i]!.x - sp[j]!.x, sp[i]!.y - sp[j]!.y));
        minD += this.rng.range(0, 0.5);
        if (minD > bestD) {
          bestD = minD;
          best = i;
        }
      }
      order.push(best);
    }
    return this.rng.shuffle(order);
  }

  // ------------------------------------------------------------ factory
  private makePlayer(id: number, s: PlayerSetup, x: number, y: number): Player {
    const ch = CHARACTERS[s.character];
    return {
      id,
      name: s.name,
      isBot: s.isBot,
      character: s.character,
      weapon: s.weapon,
      loadout: s.weapon,
      x,
      y,
      prevX: x,
      prevY: y,
      vx: 0,
      vy: 0,
      kx: 0,
      ky: 0,
      aim: Math.atan2(-y, -x),
      aiming: false,
      hp: this.cfg.match.maxHp,
      alive: true,
      respawnTimer: 0,
      invuln: 0,
      lastDamageAt: -100,
      dashCharges: ch.dashCharges,
      dashRecharge: 0,
      dashTimer: 0,
      dashDirX: 1,
      dashDirY: 0,
      dashSpeed: 0,
      dashIsSurge: false,
      iframes: 0,
      dodgedThisDash: false,
      slideTimer: 0,
      lastDashEndAt: -100,
      fireCooldown: 0,
      heat: 0,
      overheat: 0,
      lastShotAt: -100,
      charge: -1,
      firing: false,
      overdrive: 0,
      overdriveTimer: 0,
      abilityCooldown: 0,
      abilityTimer: 0,
      streak: 0,
      threat: 0,
      carried: 0,
      secured: 0,
      extractPad: -1,
      extractProgress: 0,
      revealedUntil: 0,
      nextRevealAt: 0,
      hazardTick: 0,
      lifeStart: 0,
      lastKillAt: -100,
      multi: 0,
      shotSeq: 0,
      lastHitShot: -1,
      pendingDeath: false,
      damageLog: [],
      stats: emptyStats(),
    };
  }

  private blankProjectile(): Projectile {
    return {
      active: false,
      id: 0,
      owner: -1,
      weapon: 'vortex',
      x: 0,
      y: 0,
      prevX: 0,
      prevY: 0,
      vx: 0,
      vy: 0,
      radius: 0.1,
      damage: 0,
      traveled: 0,
      range: 0,
      dashBoosted: false,
      shot: 0,
    };
  }

  allocProjectile(): Projectile {
    for (const p of this.projectiles) {
      if (!p.active) {
        p.active = true;
        p.id = this.nextProjectileId++;
        return p;
      }
    }
    // Pool exhausted: grow (logged by tests as a budget overrun).
    const p = this.blankProjectile();
    p.active = true;
    p.id = this.nextProjectileId++;
    this.projectiles.push(p);
    return p;
  }

  emit(e: SimEvent): void {
    this.events.push(e);
  }

  // ------------------------------------------------------------ queries
  threatDef(p: Player) {
    return THREAT_LEVELS[p.threat]!;
  }

  bountyOf(p: Player): number {
    const m = this.cfg.match;
    return m.killBase + Math.floor(p.carried * m.killCarryShare) + this.threatDef(p).bountyBonus;
  }

  maxSpeedOf(p: Player): number {
    const w = WEAPONS[p.weapon];
    let mul = this.threatDef(p).speedMul;
    if (p.overdriveTimer > 0) mul *= this.cfg.overdrive.speedMul;
    if (p.charge >= 0 && w.charge) mul *= w.charge.moveMul;
    if (p.firing) mul *= w.fireMoveMul;
    const ch = CHARACTERS[p.character];
    if (ch.aegis && p.abilityTimer > 0) mul *= ch.aegis.moveMul;
    return this.cfg.movement.maxSpeed * mul;
  }

  isRevealed(p: Player): boolean {
    return p.alive && p.revealedUntil > this.time;
  }

  /** Fair perception: vision radius + line of sight, or a public reveal. */
  canSee(observer: Player, target: Player, vision = 16): boolean {
    if (!target.alive) return false;
    if (this.isRevealed(target)) return true;
    const dx = target.x - observer.x;
    const dy = target.y - observer.y;
    if (dx * dx + dy * dy > vision * vision) return false;
    return this.physics.lineOfSight(observer.x, observer.y, target.x, target.y);
  }

  get timeLeft(): number {
    return Math.max(0, this.cfg.match.duration - this.matchTime);
  }

  topBounty(): { player: Player | null; bounty: number } {
    let best: Player | null = null;
    let b = 0;
    for (const p of this.players) {
      if (!p.alive) continue;
      const v = this.bountyOf(p);
      if (v > b) {
        b = v;
        best = p;
      }
    }
    return { player: best, bounty: b };
  }

  // ------------------------------------------------------------ step
  step(inputs: (InputCmd | undefined)[]): void {
    this.events.length = 0;
    const dt = this.dt;
    this.tick++;
    this.time += dt;

    if (this.phase === 'ended') return;
    if (this.phase === 'intro') {
      this.introLeft -= dt;
      const n = Math.ceil(this.introLeft);
      if (n !== this.lastCountdown && n >= 0) {
        this.lastCountdown = n;
        this.emit({ t: 'countdown', n });
      }
      if (this.introLeft <= 0) {
        this.phase = 'live';
        this.emit({ t: 'phase', phase: 'live' });
        for (const p of this.players) {
          p.lifeStart = this.time;
          p.invuln = this.cfg.match.spawnInvuln;
        }
      }
    } else if (!this.sandbox) {
      this.matchTime += dt;
    }

    const blank = emptyInput();
    for (const p of this.players) {
      p.prevX = p.x;
      p.prevY = p.y;
      this.updatePlayer(p, inputs[p.id] ?? blank, dt);
    }
    this.separatePlayers();
    updateProjectiles(this, dt);
    resolveDeaths(this);
    updateObjectives(this, dt);
    resolveDeaths(this);
    for (const p of this.players) this.updateReveal(p);

    if (!this.sandbox && this.phase === 'live' && this.matchTime >= this.cfg.match.duration) this.finish();
  }

  private updatePlayer(p: Player, inp: InputCmd, dt: number): void {
    const mv = this.cfg.movement;
    const od = this.cfg.overdrive;
    const ch = CHARACTERS[p.character];

    if (!p.alive) {
      if (this.phase === 'live') {
        p.respawnTimer -= dt;
        if (p.respawnTimer <= 0) this.respawn(p);
      }
      return;
    }

    // ---- timers
    if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);
    if (p.iframes > 0) p.iframes = Math.max(0, p.iframes - dt);
    if (p.overdriveTimer > 0) {
      p.overdriveTimer -= dt;
      if (p.overdriveTimer <= 0) {
        p.overdriveTimer = 0;
        this.emit({ t: 'overdriveEnd', p: p.id });
      }
    }
    if (p.abilityTimer > 0) {
      p.abilityTimer -= dt;
      if (p.abilityTimer <= 0) {
        p.abilityTimer = 0;
        this.emit({ t: 'abilityEnd', p: p.id, ability: ch.ability.id });
      }
    }
    const odOn = p.overdriveTimer > 0;
    if (p.abilityCooldown > 0) p.abilityCooldown = Math.max(0, p.abilityCooldown - dt / (odOn ? od.abilityCooldownMul : 1));
    if (p.dashCharges < ch.dashCharges) {
      const mul = this.threatDef(p).dashCooldownMul * (odOn ? od.dashCooldownMul : 1);
      p.dashRecharge -= dt / mul;
      if (p.dashRecharge <= 0) {
        p.dashCharges++;
        p.dashRecharge = p.dashCharges < ch.dashCharges ? mv.dashCooldown : 0;
        this.emit({ t: 'dashReady', p: p.id });
      }
    }

    const live = this.phase === 'live';

    // ---- aim
    let mx = inp.moveX;
    let my = inp.moveY;
    const ml = Math.hypot(mx, my);
    if (ml > 1) {
      mx /= ml;
      my /= ml;
    }
    const al = Math.hypot(inp.aimX, inp.aimY);
    if (al > 0.15) {
      p.aim = Math.atan2(inp.aimY, inp.aimX);
      p.aiming = true;
    } else {
      p.aiming = false;
      if (ml > 0.15 && p.dashTimer <= 0) p.aim = Math.atan2(my, mx);
    }
    if (!live) {
      mx = 0;
      my = 0;
    }

    // ---- actions
    if (live) {
      if (inp.overdrive && p.overdrive >= 100 && p.overdriveTimer <= 0) this.activateOverdrive(p);
      if (inp.ability && p.abilityCooldown <= 0) this.useAbility(p, mx, my);
      if (inp.dash && p.dashCharges > 0 && p.dashTimer <= 0) {
        this.startDash(p, mx, my, mv.dashDistance, mv.dashDuration, false);
        p.dashCharges--;
        if (p.dashRecharge <= 0) p.dashRecharge = mv.dashCooldown;
      }
    }

    // ---- movement
    this.movePlayer(p, mx, my, dt);

    // ---- weapon
    updateWeapon(this, p, inp, dt);

    // ---- interact (weapon pods)
    if (live && inp.interact) this.tryInteract(p);

    // ---- regen
    const m = this.cfg.match;
    if (p.hp < m.maxHp && this.time - p.lastDamageAt > m.regenDelay) p.hp = Math.min(m.maxHp, p.hp + m.regenRate * dt);
  }

  startDash(p: Player, mx: number, my: number, distance: number, duration: number, surge: boolean): void {
    let dx = mx;
    let dy = my;
    let l = Math.hypot(dx, dy);
    if (l < 0.2) {
      dx = Math.cos(p.aim);
      dy = Math.sin(p.aim);
      l = 1;
    }
    p.dashDirX = dx / l;
    p.dashDirY = dy / l;
    p.dashTimer = duration;
    p.dashSpeed = distance / duration;
    p.dashIsSurge = surge;
    p.iframes = this.cfg.movement.dashIFrames + (surge ? 0.03 : 0);
    p.dodgedThisDash = false;
    p.slideTimer = 0;
    // A dash cancels extraction intent only if you leave the pad (handled by pads).
    this.emit({ t: 'dash', p: p.id, x: p.x, y: p.y, dx: p.dashDirX, dy: p.dashDirY, surge });
  }

  private activateOverdrive(p: Player): void {
    const od = this.cfg.overdrive;
    p.overdrive = 0;
    p.overdriveTimer = od.duration;
    p.stats.overdrives++;
    p.overheat = 0;
    p.heat = 0;
    // Activation shockwave: pushes, never damages (space, not a free kill).
    for (const o of this.players) {
      if (o === p || !o.alive) continue;
      const dx = o.x - p.x;
      const dy = o.y - p.y;
      const d = Math.hypot(dx, dy);
      if (d < od.activationRadius && d > 1e-3) {
        const f = od.activationKnockback * (1 - d / od.activationRadius);
        o.kx += (dx / d) * f;
        o.ky += (dy / d) * f;
      }
    }
    this.emit({ t: 'overdriveStart', p: p.id, x: p.x, y: p.y });
  }

  private useAbility(p: Player, mx: number, my: number): void {
    const ch = CHARACTERS[p.character];
    const ab = ch.ability;
    p.abilityCooldown = ab.cooldown;
    if (ab.id === 'surge' && ch.surge) {
      this.startDash(p, mx, my, ch.surge.distance, ch.surge.duration, true);
    } else if (ab.id === 'aegis') {
      p.abilityTimer = ab.duration;
    } else if (ab.id === 'repulse' && ch.repulse) {
      const r = ch.repulse;
      for (const o of this.players) {
        if (o === p || !o.alive) continue;
        const dx = o.x - p.x;
        const dy = o.y - p.y;
        const d = Math.hypot(dx, dy);
        if (d > r.radius || !this.physics.lineOfSight(p.x, p.y, o.x, o.y)) continue;
        const nx = d > 1e-3 ? dx / d : 1;
        const ny = d > 1e-3 ? dy / d : 0;
        const f = r.knockback * (0.6 + 0.4 * (1 - d / r.radius));
        if (o.invuln <= 0 && o.iframes <= 0) {
          o.kx += nx * f;
          o.ky += ny * f;
        }
        applyDamage(this, o, r.damage, p.id, 'repulse', false, nx, ny, 0, o.x, o.y);
      }
      // Also clears hostile projectiles nearby — a defensive timing tool.
      for (const pr of this.projectiles) {
        if (!pr.active || pr.owner === p.id) continue;
        const dx = pr.x - p.x;
        const dy = pr.y - p.y;
        if (dx * dx + dy * dy < r.radius * r.radius) {
          pr.active = false;
          this.emit({ t: 'blocked', p: p.id, x: pr.x, y: pr.y });
        }
      }
    }
    this.emit({ t: 'ability', p: p.id, ability: ab.id, x: p.x, y: p.y, aim: p.aim });
  }

  private readonly tmpPos = { x: 0, y: 0 };
  private readonly tmpN = { x: 0, y: 0 };

  private movePlayer(p: Player, mx: number, my: number, dt: number): void {
    const mv = this.cfg.movement;
    const maxSpeed = this.maxSpeedOf(p);
    // Velocity used to integrate this tick. During a dash it covers exactly the
    // remaining dash time so dash distance is identical at any tick rate.
    let ivx: number;
    let ivy: number;
    if (p.dashTimer > 0) {
      const k = Math.min(dt, p.dashTimer) / dt;
      ivx = p.dashDirX * p.dashSpeed * k;
      ivy = p.dashDirY * p.dashSpeed * k;
      p.vx = ivx;
      p.vy = ivy;
      p.dashTimer -= dt;
      if (p.dashTimer <= 1e-9) {
        p.dashTimer = 0;
        p.slideTimer = mv.slideDuration;
        const exit = maxSpeed * mv.slideExitMul;
        p.vx = p.dashDirX * exit;
        p.vy = p.dashDirY * exit;
        p.lastDashEndAt = this.time;
      }
    } else {
      const ml = Math.hypot(mx, my);
      const tx = mx * maxSpeed;
      const ty = my * maxSpeed;
      let rate = ml > 0.05 ? mv.accel : mv.decel;
      if (p.slideTimer > 0) {
        rate *= mv.slideControl;
        p.slideTimer = Math.max(0, p.slideTimer - dt);
      }
      let dx = tx - p.vx;
      let dy = ty - p.vy;
      const dl = Math.hypot(dx, dy);
      const maxStep = rate * dt;
      if (dl > maxStep) {
        dx *= maxStep / dl;
        dy *= maxStep / dl;
      }
      p.vx += dx;
      p.vy += dy;
      ivx = p.vx;
      ivy = p.vy;
    }

    const tvx = ivx + p.kx;
    const tvy = ivy + p.ky;
    const spd = Math.hypot(tvx, tvy);
    const steps = Math.max(1, Math.ceil((spd * dt) / (mv.radius * 0.5)));
    const sdt = dt / steps;
    const pos = this.tmpPos;
    const n = this.tmpN;
    pos.x = p.x;
    pos.y = p.y;
    for (let s = 0; s < steps; s++) {
      pos.x += tvx * sdt;
      pos.y += tvy * sdt;
      if (this.physics.resolveCircle(pos, mv.radius, n)) {
        // Remove velocity into the surface so we glide along walls.
        const vn = p.vx * n.x + p.vy * n.y;
        if (vn < 0) {
          p.vx -= vn * n.x;
          p.vy -= vn * n.y;
        }
        const kn = p.kx * n.x + p.ky * n.y;
        if (kn < 0) {
          p.kx -= kn * n.x;
          p.ky -= kn * n.y;
        }
        if (p.dashTimer > 0) {
          const dn = p.dashDirX * n.x + p.dashDirY * n.y;
          if (dn < 0) {
            p.dashDirX -= dn * n.x;
            p.dashDirY -= dn * n.y;
          }
        }
      }
    }
    const hw = this.map.halfW - mv.radius;
    const hh = this.map.halfH - mv.radius;
    p.x = clamp(pos.x, -hw, hw);
    p.y = clamp(pos.y, -hh, hh);
    const decay = Math.exp(-mv.knockbackDecay * dt);
    p.kx *= decay;
    p.ky *= decay;
    if (Math.abs(p.kx) < 0.01) p.kx = 0;
    if (Math.abs(p.ky) < 0.01) p.ky = 0;
  }

  private separatePlayers(): void {
    const r2 = this.cfg.movement.radius * 2;
    const ps = this.players;
    for (let i = 0; i < ps.length; i++) {
      const a = ps[i]!;
      if (!a.alive || a.dashTimer > 0) continue;
      for (let j = i + 1; j < ps.length; j++) {
        const b = ps[j]!;
        if (!b.alive || b.dashTimer > 0) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d2 = dx * dx + dy * dy;
        if (d2 >= r2 * r2 || d2 < 1e-8) continue;
        const d = Math.sqrt(d2);
        const push = (r2 - d) * 0.5;
        const nx = dx / d;
        const ny = dy / d;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
      }
    }
    for (const p of ps) {
      if (!p.alive) continue;
      this.tmpPos.x = p.x;
      this.tmpPos.y = p.y;
      this.physics.resolveCircle(this.tmpPos, this.cfg.movement.radius);
      p.x = this.tmpPos.x;
      p.y = this.tmpPos.y;
    }
  }

  private tryInteract(p: Player): void {
    for (const pk of this.pickups) {
      if (!pk.active || pk.kind !== 'weapon' || !pk.weapon || pk.weapon === p.weapon) continue;
      const dx = pk.x - p.x;
      const dy = pk.y - p.y;
      if (dx * dx + dy * dy > 1.5 * 1.5) continue;
      p.weapon = pk.weapon;
      p.heat = 0;
      p.overheat = 0;
      p.charge = -1;
      p.fireCooldown = 0.2;
      pk.active = false;
      pk.respawnAt = this.time + 15;
      this.emit({ t: 'weaponSwap', p: p.id, weapon: p.weapon });
      return;
    }
  }

  /** Weapon pod the player is standing on (for the contextual button). */
  podInReach(p: Player): Pickup | null {
    for (const pk of this.pickups) {
      if (!pk.active || pk.kind !== 'weapon' || pk.weapon === p.weapon) continue;
      const dx = pk.x - p.x;
      const dy = pk.y - p.y;
      if (dx * dx + dy * dy <= 1.5 * 1.5) return pk;
    }
    return null;
  }

  // ------------------------------------------------------------ threat / reveal
  setStreak(p: Player, streak: number): void {
    p.streak = streak;
    const lvl = threatForStreak(streak);
    if (lvl > p.threat) {
      p.threat = lvl;
      p.stats.maxThreat = Math.max(p.stats.maxThreat, lvl);
      this.emit({ t: 'threatUp', p: p.id, level: lvl });
      if (THREAT_LEVELS[lvl]!.reveal !== 'none') p.nextRevealAt = this.time;
    } else {
      p.threat = lvl;
    }
    this.trackBounty(p);
  }

  trackBounty(p: Player): void {
    const b = this.bountyOf(p);
    if (b > p.stats.maxBounty) p.stats.maxBounty = b;
  }

  gainOverdrive(p: Player, amount: number): void {
    if (!p.alive || p.overdriveTimer > 0 || amount <= 0) return;
    const od = this.cfg.overdrive;
    let a = amount * this.threatDef(p).overdriveGainMul;
    if (p.hp < this.cfg.match.maxHp * 0.35) a *= od.lowHpGainMul;
    const before = p.overdrive;
    p.overdrive = Math.min(100, p.overdrive + a);
    if (before < 100 && p.overdrive >= 100) this.emit({ t: 'overdriveReady', p: p.id });
  }

  private updateReveal(p: Player): void {
    if (!p.alive) return;
    const mode = this.threatDef(p).reveal;
    if (mode === 'constant') {
      p.revealedUntil = Math.max(p.revealedUntil, this.time + 0.25);
    } else if (mode === 'periodic' && this.time >= p.nextRevealAt) {
      p.revealedUntil = Math.max(p.revealedUntil, this.time + this.cfg.match.revealDuration);
      p.nextRevealAt = this.time + this.cfg.match.revealInterval;
      this.emit({ t: 'reveal', p: p.id, x: p.x, y: p.y });
    }
  }

  // ------------------------------------------------------------ respawn
  chooseSpawn(p: Player): { x: number; y: number } {
    let best = this.map.spawns[0]!;
    let bestScore = -Infinity;
    for (const s of this.map.spawns) {
      let minD = 40;
      let seen = false;
      for (const o of this.players) {
        if (o === p || !o.alive) continue;
        const d = Math.hypot(o.x - s.x, o.y - s.y);
        if (d < minD) minD = d;
        if (d < 18 && this.physics.lineOfSight(o.x, o.y, s.x, s.y)) seen = true;
      }
      const score = Math.min(minD, 20) - (seen ? 10 : 0) + this.rng.range(0, 3);
      if (score > bestScore) {
        bestScore = score;
        best = s;
      }
    }
    return best;
  }

  respawn(p: Player): void {
    const s = this.chooseSpawn(p);
    const ch = CHARACTERS[p.character];
    p.x = p.prevX = s.x;
    p.y = p.prevY = s.y;
    p.vx = p.vy = p.kx = p.ky = 0;
    p.hp = this.cfg.match.maxHp;
    p.alive = true;
    p.pendingDeath = false;
    p.invuln = this.cfg.match.spawnInvuln;
    p.dashCharges = ch.dashCharges;
    p.dashRecharge = 0;
    p.dashTimer = 0;
    p.slideTimer = 0;
    p.iframes = 0;
    p.heat = 0;
    p.overheat = 0;
    p.charge = -1;
    p.fireCooldown = 0;
    p.weapon = p.loadout;
    p.abilityTimer = 0;
    p.lifeStart = this.time;
    p.damageLog.length = 0;
    p.aim = Math.atan2(-s.y, -s.x);
    this.emit({ t: 'respawn', p: p.id, x: s.x, y: s.y });
  }

  /** Called by combat when a player dies. */
  killPlayer(p: Player): void {
    p.alive = false;
    p.pendingDeath = false;
    p.respawnTimer = this.cfg.match.respawnDelay;
    p.stats.deaths++;
    p.stats.longestLife = Math.max(p.stats.longestLife, this.time - p.lifeStart);
    p.streak = 0;
    p.threat = 0;
    p.carried = 0;
    p.overdrive *= this.cfg.overdrive.keepOnDeath;
    if (p.overdriveTimer > 0) this.emit({ t: 'overdriveEnd', p: p.id });
    p.overdriveTimer = 0;
    p.abilityTimer = 0;
    p.dashTimer = 0;
    p.charge = -1;
    p.firing = false;
    p.extractPad = -1;
    p.extractProgress = 0;
    p.revealedUntil = 0;
    p.vx = p.vy = p.kx = p.ky = 0;
  }

  // ------------------------------------------------------------ end
  private finish(): void {
    this.phase = 'ended';
    const share = this.cfg.match.survivorBankShare;
    const survivorBank: number[] = [];
    for (const p of this.players) {
      survivorBank[p.id] = 0;
      if (!p.alive) continue;
      p.stats.longestLife = Math.max(p.stats.longestLife, this.time - p.lifeStart);
      const bank = Math.floor(p.carried * share);
      p.secured += bank;
      survivorBank[p.id] = bank;
      p.carried = 0;
      p.extractPad = -1;
    }
    this.result = buildResult(this, survivorBank);
    this.emit({ t: 'phase', phase: 'ended' });
  }

  /** Force-applies damage from outside (tests / tutorial scripting). */
  damage(target: Player, amount: number, attacker: number, source: DamageSource): void {
    applyDamage(this, target, amount, attacker, source, false, 0, 0, 0, target.x, target.y);
    resolveDeaths(this);
  }
}
