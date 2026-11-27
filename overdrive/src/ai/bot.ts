/**
 * Utility-AI bot brain. Produces the same InputCmd a human produces, so bots
 * obey exactly the same rules (cooldowns, heat, spread, collisions).
 *
 * Fairness constraints:
 *   - perception = vision radius + line of sight, public reveals, and hearing
 *     gunfire (noisy position) — never a wallhack;
 *   - reaction delay before engaging a newly seen enemy;
 *   - aim is rate-limited and carries a slowly drifting error;
 *   - dodges are probabilistic and decided once per incoming shot.
 */
import { angleDiff, clamp, DEG, type Vec2 } from '../core/math';
import { Rng } from '../core/rng';
import { CHARACTERS } from '../config/characters';
import { WEAPONS } from '../config/weapons';
import { emptyInput, type InputCmd, type Player } from '../sim/types';
import type { World } from '../sim/world';
import type { NavGrid } from './nav';
import type { BotProfile } from './profiles';

type Goal = 'fight' | 'retreat' | 'extract' | 'collect' | 'hunt' | 'investigate' | 'weapon' | 'explore';

interface Known {
  x: number;
  y: number;
  vx: number;
  vy: number;
  firstSeen: number;
  lastSeen: number;
  visible: boolean;
}

const VISION = 16;
const HEARING = 24;

export class BotBrain {
  readonly id: number;
  readonly profile: BotProfile;
  private readonly w: World;
  private readonly nav: NavGrid;
  private readonly rng: Rng;
  private readonly cmd: InputCmd = emptyInput();

  private known = new Map<number, Known>();
  private heard: { x: number; y: number; t: number } | null = null;

  goal: Goal = 'explore';
  private goalX = 0;
  private goalY = 0;
  private targetId = -1;
  private path: Vec2[] | null = null;
  private pathIdx = 0;
  private pathGX = 1e9;
  private pathGY = 1e9;
  private nextRepath = 0;
  private nextThink = 0;
  private nextPerceive = 0;
  private strafeDir = 1;
  private nextStrafeFlip = 0;
  private aimAngle = 0;
  private aimNoise = 0;
  private aimNoiseTarget = 0;
  private nextNoise = 0;
  private firePauseUntil = 0;
  private railRelease = 0;
  private decided = new Set<number>();
  private nextDecidedClear = 0;
  private railWatch = new Map<number, number>();
  private stuckX = 0;
  private stuckY = 0;
  private stuckT = 0;
  private stuckCount = 0;
  private exploreX = 0;
  private exploreY = 0;
  private exploreUntil = 0;
  private wasAlive = true;

  constructor(world: World, nav: NavGrid, id: number, profile: BotProfile, seed: number) {
    this.w = world;
    this.nav = nav;
    this.id = id;
    this.profile = profile;
    this.rng = new Rng(seed);
    this.strafeDir = this.rng.chance(0.5) ? 1 : -1;
  }

  private get me(): Player {
    return this.w.players[this.id]!;
  }

  hear(x: number, y: number): void {
    const me = this.me;
    const d = Math.hypot(x - me.x, y - me.y);
    if (d > HEARING || d < 2) return;
    const noise = 1.5 + d * 0.08;
    this.heard = { x: x + this.rng.range(-noise, noise), y: y + this.rng.range(-noise, noise), t: this.w.time };
  }

  onWorldChanged(): void {
    this.nextRepath = 0;
  }

  // ------------------------------------------------------------------ main
  think(): InputCmd {
    const cmd = this.cmd;
    cmd.moveX = cmd.moveY = cmd.aimX = cmd.aimY = 0;
    cmd.fire = cmd.dash = cmd.ability = cmd.overdrive = cmd.interact = false;
    const w = this.w;
    const me = this.me;
    if (!me.alive) {
      this.wasAlive = false;
      return cmd;
    }
    if (!this.wasAlive) {
      this.wasAlive = true;
      this.path = null;
      this.known.clear();
      this.goal = 'explore';
      this.aimAngle = me.aim;
    }
    if (w.phase !== 'live') {
      this.aimAngle = me.aim;
      return cmd;
    }
    const t = w.time;
    if (t >= this.nextPerceive) {
      this.perceive();
      this.nextPerceive = t + 0.1;
    }
    if (t >= this.nextDecidedClear) {
      this.decided.clear();
      this.nextDecidedClear = t + 2;
    }
    if (t >= this.nextThink) {
      this.decide();
      this.nextThink = t + 0.25 + this.rng.range(0, 0.1);
    }
    if (this.profile.passive) {
      this.passiveBehaviour(cmd);
      return cmd;
    }

    const target = this.targetId >= 0 ? w.players[this.targetId] : undefined;
    const tk = target ? this.known.get(target.id) : undefined;
    const engaged = !!target && target.alive && !!tk && tk.visible && t - tk.firstSeen >= this.profile.reaction;

    // ---- movement
    let mx = 0;
    let my = 0;
    if (this.goal === 'fight' && target && tk) {
      [mx, my] = this.combatMove(target, tk);
    } else if (this.goal === 'extract' && me.extractPad >= 0) {
      const pad = w.pads[me.extractPad]!;
      [mx, my] = this.holdPosition(pad.x, pad.y, engaged && target ? target : null);
    } else {
      [mx, my] = this.followPath(this.goalX, this.goalY);
    }
    [mx, my] = this.avoid(mx, my);
    cmd.moveX = mx;
    cmd.moveY = my;

    // ---- aim / fire
    if (engaged && target) this.aimAndFire(target, cmd);
    else this.idleWeapon(cmd, mx, my);

    // ---- reactive
    this.dodge(cmd);
    this.useAbility(cmd, target, engaged);
    this.useOverdrive(cmd, target, engaged);
    if (this.goal === 'weapon') {
      const pod = w.podInReach(me);
      if (pod && pod.weapon && this.profile.weapons.includes(pod.weapon)) cmd.interact = true;
    }
    this.checkStuck(mx, my);
    return cmd;
  }

  // ------------------------------------------------------------------ perception
  private perceive(): void {
    const w = this.w;
    const me = this.me;
    for (const o of w.players) {
      if (o.id === me.id) continue;
      let k = this.known.get(o.id);
      const vis = o.alive && w.canSee(me, o, VISION);
      if (vis) {
        if (!k || !k.visible) {
          k = { x: o.x, y: o.y, vx: o.vx, vy: o.vy, firstSeen: w.time, lastSeen: w.time, visible: true };
          this.known.set(o.id, k);
        }
        k.x = o.x;
        k.y = o.y;
        k.vx = o.vx;
        k.vy = o.vy;
        k.lastSeen = w.time;
        k.visible = true;
      } else if (k) {
        k.visible = false;
        if (!o.alive || w.time - k.lastSeen > 6) this.known.delete(o.id);
      }
    }
  }

  // ------------------------------------------------------------------ decision
  private decide(): void {
    const w = this.w;
    const me = this.me;
    const p = this.profile;
    const hpR = me.hp / w.cfg.match.maxHp;
    const scores: [Goal, number, number, number, number][] = []; // goal, score, x, y, targetId

    // Fight: best visible enemy.
    let bestFight = 0;
    let bestTarget = -1;
    let nearestThreat: Player | null = null;
    let nearestThreatD = 1e9;
    for (const [id, k] of this.known) {
      const o = w.players[id]!;
      if (!o.alive) continue;
      const d = Math.hypot(k.x - me.x, k.y - me.y);
      if (k.visible && d < nearestThreatD) {
        nearestThreatD = d;
        nearestThreat = o;
      }
      if (!k.visible && w.time - k.lastSeen > 1.2) continue;
      const bounty = w.bountyOf(o);
      let s = (0.35 + p.aggression) * (0.5 + hpR) * (1 + bounty / 400) * (1.6 - o.hp / 100) / (1 + d / 10);
      if (o.threat >= 4) s += p.aggression * 0.3;
      if (id === this.targetId) s *= 1.25;
      if (s > bestFight) {
        bestFight = s;
        bestTarget = id;
      }
    }
    if (bestTarget >= 0) {
      const k = this.known.get(bestTarget)!;
      scores.push(['fight', bestFight, k.x, k.y, bestTarget]);
    }

    // Retreat.
    if (nearestThreat && hpR < p.caution + 0.1 && nearestThreatD < 13) {
      const pt = this.retreatPoint(nearestThreat);
      scores.push(['retreat', 1.6 + (p.caution - hpR) * 3, pt.x, pt.y, nearestThreat.id]);
    }

    // Extract.
    if (me.carried > 0 && w.extractionOnline) {
      let pad = null;
      let pd = 1e9;
      for (const pp of w.pads) {
        if (pp.state !== 'open') continue;
        const d = Math.hypot(pp.x - me.x, pp.y - me.y);
        if (d < pd) {
          pd = d;
          pad = pp;
        }
      }
      if (pad) {
        let s = (me.carried / 160) * (1.25 - p.greed) * (1 + (me.threat >= 4 ? 0.8 : 0) + (hpR < 0.5 ? 0.5 : 0));
        if (w.finalCall) s *= 2.5;
        if (w.timeLeft < 14) s *= 3;
        s /= 1 + pd / 28;
        if (me.extractPad >= 0 || this.goal === 'extract') s *= 1.6;
        scores.push(['extract', s, pad.x, pad.y, -1]);
      }
    }

    // Collect.
    let bestPk: { x: number; y: number; s: number } | null = null;
    for (const pk of w.pickups) {
      if (!pk.active || pk.kind === 'weapon') continue;
      const d = Math.hypot(pk.x - me.x, pk.y - me.y);
      if (d > (pk.kind === 'core' ? 34 : 15)) continue;
      const s = (pk.value / 45 + (pk.kind === 'core' ? 2.2 : 0)) / (1 + d / 7);
      if (!bestPk || s > bestPk.s) bestPk = { x: pk.x, y: pk.y, s };
    }
    if (bestPk) scores.push(['collect', bestPk.s * (this.goal === 'collect' ? 1.2 : 1), bestPk.x, bestPk.y, -1]);

    // Hunt revealed dominant players.
    if (hpR > 0.5) {
      for (const o of w.players) {
        if (o.id === me.id || !o.alive || !w.isRevealed(o)) continue;
        const d = Math.hypot(o.x - me.x, o.y - me.y);
        const s = p.aggression * (w.bountyOf(o) / 320) / (1 + d / 22);
        scores.push(['hunt', s * (this.goal === 'hunt' && this.targetId === o.id ? 1.2 : 1), o.x, o.y, o.id]);
      }
    }

    // Investigate gunfire.
    if (this.heard && w.time - this.heard.t < 3) {
      const d = Math.hypot(this.heard.x - me.x, this.heard.y - me.y);
      scores.push(['investigate', (p.aggression * 0.5 * hpR) / (1 + d / 18), this.heard.x, this.heard.y, -1]);
    }

    // Weapon pods.
    if (me.weapon !== p.weapons[0]) {
      for (const pk of w.pickups) {
        if (!pk.active || pk.kind !== 'weapon' || pk.weapon !== p.weapons[0]) continue;
        const d = Math.hypot(pk.x - me.x, pk.y - me.y);
        if (d < 16) scores.push(['weapon', 0.55 / (1 + d / 10), pk.x, pk.y, -1]);
      }
    }

    // Explore baseline.
    if (w.time >= this.exploreUntil || Math.hypot(this.exploreX - me.x, this.exploreY - me.y) < 2) this.pickExplore();
    scores.push(['explore', 0.12, this.exploreX, this.exploreY, -1]);

    let best = scores[0]!;
    for (const s of scores) {
      const sc = s[0] === this.goal ? s[1] * 1.15 : s[1];
      const bs = best[0] === this.goal ? best[1] * 1.15 : best[1];
      if (sc > bs) best = s;
    }
    this.goal = best[0];
    this.goalX = best[2];
    this.goalY = best[3];
    // Keep shooting the most relevant visible enemy whatever the goal.
    this.targetId = best[0] === 'fight' || best[0] === 'hunt' ? best[4] : bestTarget;
    if (best[0] === 'retreat') this.targetId = bestTarget;
  }

  private pickExplore(): void {
    const m = this.w.map;
    const pool: Vec2[] = [...m.cellSpots, ...m.extractionPads, ...m.lamps, { x: 0, y: 5 }, { x: 0, y: -5 }];
    const me = this.me;
    for (let i = 0; i < 6; i++) {
      const c = this.rng.pick(pool);
      if (Math.hypot(c.x - me.x, c.y - me.y) > 8) {
        this.exploreX = c.x;
        this.exploreY = c.y;
        break;
      }
    }
    this.exploreUntil = this.w.time + 12;
  }

  private retreatPoint(threat: Player): Vec2 {
    const w = this.w;
    const me = this.me;
    let best: Vec2 = { x: me.x, y: me.y };
    let bs = -Infinity;
    const cands: Vec2[] = [...w.map.spawns, ...w.map.cellSpots];
    for (const c of cands) {
      const dThreat = Math.hypot(c.x - threat.x, c.y - threat.y);
      const dMe = Math.hypot(c.x - me.x, c.y - me.y);
      if (dMe > 22) continue;
      // Do not run through the threat.
      const towardThreat = (c.x - me.x) * (threat.x - me.x) + (c.y - me.y) * (threat.y - me.y) > 0;
      const hidden = !w.physics.lineOfSight(threat.x, threat.y, c.x, c.y);
      const s = dThreat - dMe * 0.4 + (hidden ? 8 : 0) - (towardThreat ? 12 : 0);
      if (s > bs) {
        bs = s;
        best = c;
      }
    }
    return best;
  }

  // ------------------------------------------------------------------ movement
  private followPath(gx: number, gy: number): [number, number] {
    const me = this.me;
    const w = this.w;
    const dGoal = Math.hypot(gx - me.x, gy - me.y);
    if (dGoal < 0.5) return [0, 0];
    if (!this.path || w.time >= this.nextRepath || Math.hypot(gx - this.pathGX, gy - this.pathGY) > 1.5) {
      const hazardHot = w.hazards.some((h) => h.state !== 'idle');
      this.path = this.nav.findPath(me.x, me.y, gx, gy, hazardHot);
      this.pathIdx = 0;
      this.pathGX = gx;
      this.pathGY = gy;
      this.nextRepath = w.time + 1.5 + this.rng.range(0, 0.5);
    }
    if (!this.path || this.path.length === 0) {
      const l = dGoal || 1;
      return [(gx - me.x) / l, (gy - me.y) / l];
    }
    let wp = this.path[this.pathIdx]!;
    while (Math.hypot(wp.x - me.x, wp.y - me.y) < 0.6 && this.pathIdx < this.path.length - 1) {
      this.pathIdx++;
      wp = this.path[this.pathIdx]!;
    }
    const dx = wp.x - me.x;
    const dy = wp.y - me.y;
    const l = Math.hypot(dx, dy) || 1;
    // Slow down onto the final point to avoid orbiting it.
    const last = this.pathIdx === this.path.length - 1;
    const s = last ? clamp(l / 1.2, 0.3, 1) : 1;
    return [(dx / l) * s, (dy / l) * s];
  }

  private combatMove(target: Player, k: Known): [number, number] {
    const w = this.w;
    const me = this.me;
    const t = w.time;
    if (!k.visible) return this.followPath(k.x, k.y);
    const dx = k.x - me.x;
    const dy = k.y - me.y;
    const d = Math.hypot(dx, dy) || 1;
    const ux = dx / d;
    const uy = dy / d;
    if (t >= this.nextStrafeFlip) {
      this.strafeDir = this.rng.chance(0.65) ? -this.strafeDir : this.strafeDir;
      this.nextStrafeFlip = t + this.rng.range(0.45, 1.3);
    }
    let ideal = WEAPONS[me.weapon].idealRange;
    if (this.profile.aggression > 0.8) ideal *= 0.8;
    if (target.hp < 35) ideal *= 0.7;
    const radial = clamp((d - ideal) / 3, -1, 1);
    const strafe = 0.75 + this.profile.dodge * 0.3;
    const mx = ux * radial + -uy * this.strafeDir * strafe;
    const my = uy * radial + ux * this.strafeDir * strafe;
    const l = Math.hypot(mx, my) || 1;
    return [mx / l, my / l];
  }

  private holdPosition(cx: number, cy: number, threat: Player | null): [number, number] {
    const me = this.me;
    const dx = cx - me.x;
    const dy = cy - me.y;
    const d = Math.hypot(dx, dy);
    if (threat) {
      // Juke inside the pad while staying in it.
      if (this.w.time >= this.nextStrafeFlip) {
        this.strafeDir = -this.strafeDir;
        this.nextStrafeFlip = this.w.time + this.rng.range(0.35, 0.8);
      }
      const tx = threat.x - me.x;
      const ty = threat.y - me.y;
      const tl = Math.hypot(tx, ty) || 1;
      let mx = (-ty / tl) * this.strafeDir * 0.7 + (d > 0.9 ? dx / d : 0);
      let my = (tx / tl) * this.strafeDir * 0.7 + (d > 0.9 ? dy / d : 0);
      const l = Math.hypot(mx, my) || 1;
      mx /= l;
      my /= l;
      return [mx * 0.8, my * 0.8];
    }
    if (d < 0.6) return [0, 0];
    return [(dx / d) * 0.6, (dy / d) * 0.6];
  }

  /** Steers around blockers and live hazards. */
  private avoid(mx: number, my: number): [number, number] {
    const l = Math.hypot(mx, my);
    if (l < 0.05) return this.escapeHazard(0, 0);
    const me = this.me;
    const base = Math.atan2(my, mx);
    for (const off of [0, 0.5, -0.5, 1.0, -1.0, 1.6, -1.6]) {
      const a = base + off * this.strafeDir;
      const ex = me.x + Math.cos(a) * 1.1;
      const ey = me.y + Math.sin(a) * 1.1;
      if (!this.w.physics.lineOfSight(me.x, me.y, ex, ey, 0.4)) continue;
      if (this.inHotHazard(ex, ey)) continue;
      return this.escapeHazard(Math.cos(a) * l, Math.sin(a) * l);
    }
    return this.escapeHazard(mx, my);
  }

  private inHotHazard(x: number, y: number): boolean {
    for (const h of this.w.hazards) {
      if (h.state === 'idle') continue;
      if (x > h.minX - 0.4 && x < h.maxX + 0.4 && y > h.minY - 0.4 && y < h.maxY + 0.4) return true;
    }
    return false;
  }

  private escapeHazard(mx: number, my: number): [number, number] {
    const me = this.me;
    for (const h of this.w.hazards) {
      if (h.state === 'idle') continue;
      if (me.x > h.minX - 0.5 && me.x < h.maxX + 0.5 && me.y > h.minY - 0.5 && me.y < h.maxY + 0.5) {
        const cy = (h.minY + h.maxY) / 2;
        return [mx * 0.3, me.y >= cy ? 1 : -1];
      }
    }
    return [mx, my];
  }

  private checkStuck(mx: number, my: number): void {
    const me = this.me;
    const t = this.w.time;
    if (t - this.stuckT < 1) return;
    const moved = Math.hypot(me.x - this.stuckX, me.y - this.stuckY);
    if (Math.hypot(mx, my) > 0.5 && moved < 0.4) {
      this.stuckCount++;
      this.nextRepath = 0;
      this.strafeDir = -this.strafeDir;
      if (this.stuckCount >= 3) {
        this.pickExplore();
        this.goal = 'explore';
        this.goalX = this.exploreX;
        this.goalY = this.exploreY;
        this.stuckCount = 0;
      }
    } else {
      this.stuckCount = 0;
    }
    this.stuckX = me.x;
    this.stuckY = me.y;
    this.stuckT = t;
  }

  // ------------------------------------------------------------------ weapon
  private aimAndFire(target: Player, cmd: InputCmd): void {
    const w = this.w;
    const me = this.me;
    const def = WEAPONS[me.weapon];
    const p = this.profile;
    const dx = target.x - me.x;
    const dy = target.y - me.y;
    const d = Math.hypot(dx, dy);
    const tHit = def.projectileSpeed > 0 ? d / def.projectileSpeed : 0;
    const px = target.x + target.vx * tHit * p.lead;
    const py = target.y + target.vy * tHit * p.lead;
    const desired = Math.atan2(py - me.y, px - me.x);
    if (w.time >= this.nextNoise) {
      const moving = Math.hypot(target.vx, target.vy) > 2;
      this.aimNoiseTarget = this.rng.gaussian() * p.aimErrorDeg * DEG * (moving ? 1.2 : 0.75);
      this.nextNoise = w.time + this.rng.range(0.2, 0.4);
    }
    this.aimNoise += (this.aimNoiseTarget - this.aimNoise) * 0.15;
    const wanted = desired + this.aimNoise;
    const diff = angleDiff(this.aimAngle, wanted);
    const maxTurn = p.turnRate * w.dt;
    this.aimAngle += clamp(diff, -maxTurn, maxTurn);
    cmd.aimX = Math.cos(this.aimAngle);
    cmd.aimY = Math.sin(this.aimAngle);
    const err = Math.abs(angleDiff(this.aimAngle, desired));
    const los = w.physics.lineOfSight(me.x, me.y, target.x, target.y, 0.12);
    const inRange = d <= def.range * 0.95;
    if (!los || !inRange) {
      if (def.charge && me.charge >= 0) cmd.fire = me.charge < def.charge.time + 0.8; // keep holding a while
      return;
    }
    if (def.charge) {
      if (me.charge < 0) {
        this.railRelease = def.charge.time + this.rng.range(0, def.charge.perfectWindow * (0.3 + 0.9 * (1 - p.aimErrorDeg / 10)));
        cmd.fire = true;
      } else {
        const ready = me.charge >= this.railRelease;
        cmd.fire = !(ready && err < 0.07) && me.charge < def.charge.time + 1.2;
      }
      return;
    }
    if (me.overheat > 0) return;
    if (w.time < this.firePauseUntil) return;
    if (def.heatPerShot > 0 && me.heat > 0.82 && me.overdriveTimer <= 0 && this.rng.chance(p.heatDiscipline * 0.25)) {
      this.firePauseUntil = w.time + 0.45;
      return;
    }
    const tol = def.pellets > 1 ? 0.32 : 0.2;
    cmd.fire = err < tol && (def.pellets === 1 || d < def.range * 0.85);
  }

  private idleWeapon(cmd: InputCmd, mx: number, my: number): void {
    const me = this.me;
    const def = WEAPONS[me.weapon];
    // Release a stale charge, otherwise face movement.
    if (def.charge && me.charge >= 0) cmd.fire = me.charge < def.charge.time + 0.6;
    const l = Math.hypot(mx, my);
    if (l > 0.2) this.aimAngle = Math.atan2(my, mx);
  }

  // ------------------------------------------------------------------ reactions
  private dodge(cmd: InputCmd): void {
    const w = this.w;
    const me = this.me;
    if (me.dashCharges <= 0 || me.dashTimer > 0 || this.profile.dodge <= 0) return;
    for (const pr of w.projectiles) {
      if (!pr.active || pr.owner === me.id) continue;
      const rx = me.x - pr.x;
      const ry = me.y - pr.y;
      const vv = pr.vx * pr.vx + pr.vy * pr.vy;
      if (vv < 1) continue;
      const tc = (rx * pr.vx + ry * pr.vy) / vv;
      if (tc < 0 || tc > 0.22) continue;
      const cx = rx - pr.vx * tc;
      const cy = ry - pr.vy * tc;
      if (cx * cx + cy * cy > 0.8 * 0.8) continue;
      if (this.decided.has(pr.id)) continue;
      this.decided.add(pr.id);
      if (!this.rng.chance(this.profile.dodge)) continue;
      const v = Math.sqrt(vv);
      let perpX = -pr.vy / v;
      let perpY = pr.vx / v;
      if (cx * perpX + cy * perpY < 0) {
        perpX = -perpX;
        perpY = -perpY;
      }
      cmd.dash = true;
      cmd.moveX = perpX;
      cmd.moveY = perpY;
      return;
    }
    // Telegraphed rail: an enemy charging and pointing at us.
    for (const o of w.players) {
      if (o.id === me.id || !o.alive || o.charge < 0.35) continue;
      const k = this.known.get(o.id);
      if (!k || !k.visible) continue;
      const toMe = Math.atan2(me.y - o.y, me.x - o.x);
      if (Math.abs(angleDiff(o.aim, toMe)) > 0.07) continue;
      if (this.railWatch.get(o.id) === o.shotSeq) continue;
      this.railWatch.set(o.id, o.shotSeq);
      this.strafeDir = -this.strafeDir;
      if (this.rng.chance(this.profile.dodge * 0.6)) {
        cmd.dash = true;
        cmd.moveX = -Math.sin(toMe) * this.strafeDir;
        cmd.moveY = Math.cos(toMe) * this.strafeDir;
      }
      return;
    }
  }

  private useAbility(cmd: InputCmd, target: Player | undefined, engaged: boolean): void {
    const me = this.me;
    const w = this.w;
    if (me.abilityCooldown > 0 || !this.rng.chance(this.profile.abilitySkill * 0.15)) return;
    const ab = CHARACTERS[me.character].ability.id;
    const d = target ? Math.hypot(target.x - me.x, target.y - me.y) : 99;
    if (ab === 'surge') {
      if (this.goal === 'retreat' && d < 9) cmd.ability = true;
      else if (engaged && target && target.hp < 45 && d > 4 && d < 9) {
        cmd.ability = true;
        cmd.moveX = (target.x - me.x) / d;
        cmd.moveY = (target.y - me.y) / d;
      }
    } else if (ab === 'aegis') {
      if (engaged && target && d < 15 && w.time - me.lastDamageAt < 0.4) cmd.ability = true;
    } else if (ab === 'repulse') {
      let near = 0;
      for (const o of w.players) if (o.id !== me.id && o.alive && Math.hypot(o.x - me.x, o.y - me.y) < 4) near++;
      if ((engaged && d < 3) || near >= 2) cmd.ability = true;
    }
  }

  private useOverdrive(cmd: InputCmd, target: Player | undefined, engaged: boolean): void {
    const me = this.me;
    if (me.overdrive < 100) return;
    const d = target ? Math.hypot(target.x - me.x, target.y - me.y) : 99;
    if ((engaged && d < 12) || (this.goal === 'retreat' && me.hp < 45) || (me.extractPad >= 0 && engaged)) cmd.overdrive = true;
  }

  // ------------------------------------------------------------------ training dummy
  private passiveBehaviour(cmd: InputCmd): void {
    const me = this.me;
    const w = this.w;
    if (w.time >= this.exploreUntil || Math.hypot(this.exploreX - me.x, this.exploreY - me.y) < 0.8) {
      this.exploreX = me.x + this.rng.range(-4, 4);
      this.exploreY = me.y + this.rng.range(-4, 4);
      this.exploreUntil = w.time + this.rng.range(1.5, 3);
    }
    const [mx, my] = this.avoid(...this.followPath(this.exploreX, this.exploreY));
    cmd.moveX = mx * 0.45;
    cmd.moveY = my * 0.45;
  }
}
