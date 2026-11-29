/**
 * Event-driven visual effects. Every effect is pooled (fixed meshes /
 * instanced buffers / particle slots) so heavy fights never allocate.
 */
import * as THREE from 'three';
import { WEAPONS } from '../config/weapons';
import type { Player, SimEvent } from '../sim/types';
import type { World } from '../sim/world';
import { additive, PALETTE } from './materials';
import { ParticleSystem } from './particles';
import { getTextures } from './textures';
import { WEAPON_COLORS } from './models';
import type { RayHit } from '../sim/physics';

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpS = new THREE.Vector3();
const tmpP = new THREE.Vector3();
const tmpC = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);
const tmpE = new THREE.Euler();
const SHOT_H = 1.25;

interface Timed {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  max: number;
  size0: number;
  size1: number;
  opacity: number;
}

function pool(n: number, make: () => THREE.Mesh, parent: THREE.Object3D): Timed[] {
  const out: Timed[] = [];
  for (let i = 0; i < n; i++) {
    const mesh = make();
    mesh.visible = false;
    parent.add(mesh);
    out.push({ mesh, mat: mesh.material as THREE.MeshBasicMaterial, life: 0, max: 1, size0: 1, size1: 1, opacity: 1 });
  }
  return out;
}

function take<T extends Timed>(list: T[]): T {
  let best = list[0]!;
  for (const t of list) {
    if (t.life <= 0) return t;
    if (t.life < best.life) best = t;
  }
  return best;
}

export interface VfxHooks {
  shake(amount: number): void;
  kick(dx: number, dy: number, s: number): void;
  pulse(): void;
  characterShot(id: number, strength: number): void;
  characterHit(id: number, dx: number, dy: number): void;
  characterShield(id: number): void;
  characterDash(id: number, duration: number): void;
  characterSpawn(id: number): void;
  characterDeath(id: number): void;
  muzzle(id: number, out: THREE.Vector3): THREE.Vector3;
}

export class Vfx {
  readonly root = new THREE.Group();
  readonly sparks: ParticleSystem;
  readonly smoke: ParticleSystem;
  private readonly tracers: THREE.InstancedMesh;
  private readonly heads: THREE.InstancedMesh;
  private readonly flashes: Timed[];
  private readonly rings: Timed[];
  private readonly beams: (Timed & { x0: number; z0: number; x1: number; z1: number; width: number })[];
  private readonly scorches: Timed[];
  private readonly lasers: THREE.Mesh[] = [];
  private readonly debris: THREE.InstancedMesh;
  private readonly debrisState: { x: number; y: number; z: number; vx: number; vy: number; vz: number; rx: number; ry: number; life: number; s: number; color: number }[] = [];
  private readonly lights: { light: THREE.PointLight; life: number; max: number; peak: number }[] = [];
  private readonly aimLine: THREE.Mesh;
  private readonly aimCone: THREE.Mesh;
  private aimConeSpread = -1;
  private readonly targetMarker: THREE.Mesh;
  private readonly hit: RayHit = { t: 1, kind: 'none', index: -1, nx: 0, ny: 0 };
  private readonly rnd = Math.random;
  reduceFlashes = false;
  private time = 0;
  private emberAcc = 0;

  constructor(particleCap: number, pointLights: boolean) {
    const tx = getTextures();
    this.sparks = new ParticleSystem(Math.floor(particleCap * 0.7), true, 0.0);
    this.smoke = new ParticleSystem(Math.floor(particleCap * 0.3), false, 0.3);
    this.root.add(this.smoke.points, this.sparks.points);

    const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    // Tracers: unit quad along +X, scaled per instance.
    const tg = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    tg.translate(-0.5, 0, 0);
    this.tracers = new THREE.InstancedMesh(tg, additive(tx.streak, 0xffffff, 1), 320);
    this.tracers.frustumCulled = false;
    this.tracers.count = 0;
    this.heads = new THREE.InstancedMesh(flat, additive(tx.glow, 0xffffff, 0.9), 320);
    this.heads.frustumCulled = false;
    this.heads.count = 0;
    for (let i = 0; i < 320; i++) {
      this.tracers.setColorAt(i, tmpC.set(0xffffff));
      this.heads.setColorAt(i, tmpC.set(0xffffff));
    }
    this.root.add(this.tracers, this.heads);

    this.flashes = pool(24, () => new THREE.Mesh(flat, additive(tx.star, 0xffffff, 1)), this.root);
    this.rings = pool(16, () => new THREE.Mesh(flat, additive(tx.ring, 0xffffff, 1)), this.root);
    this.beams = pool(8, () => new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), additive(tx.beam, 0xffffff, 1)), this.root).map((t) => ({ ...t, x0: 0, z0: 0, x1: 0, z1: 0, width: 0.3 }));
    for (const b of this.beams) (b.mesh.material as THREE.MeshBasicMaterial).map = tx.streak;
    this.scorches = pool(14, () => new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ map: tx.scorch, transparent: true, depthWrite: false, opacity: 0.8 })), this.root);

    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0.5, 0, 0), additive(tx.streak, PALETTE.red, 0.8));
      m.visible = false;
      this.lasers.push(m);
      this.root.add(m);
    }

    const dg = new THREE.BoxGeometry(1, 1, 1);
    this.debris = new THREE.InstancedMesh(dg, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0.5 }), 80);
    this.debris.count = 0;
    this.debris.frustumCulled = false;
    for (let i = 0; i < 80; i++) this.debris.setColorAt(i, tmpC.set(0x777777));
    this.root.add(this.debris);

    if (pointLights) {
      for (let i = 0; i < 2; i++) {
        const light = new THREE.PointLight(0xff8a2a, 0, 14, 1.6);
        light.position.set(0, -50, 0);
        this.root.add(light);
        this.lights.push({ light, life: 0, max: 1, peak: 0 });
      }
    }

    // Local aim indicators.
    const lg = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    lg.translate(0.5, 0, 0);
    // Streak texture is bright at u = 1: flip U so the line is brightest at the player and fades toward max range.
    const luv = lg.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < luv.count; i++) luv.setX(i, 1 - luv.getX(i));
    this.aimLine = new THREE.Mesh(lg, additive(tx.streak, 0xffffff, 0.45));
    this.aimLine.visible = false;
    this.aimCone = new THREE.Mesh(new THREE.BufferGeometry(), additive(null, 0xffffff, 0.12));
    this.aimCone.visible = false;
    this.targetMarker = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.9).rotateX(-Math.PI / 2), additive(tx.ring, PALETTE.red, 0.9));
    this.targetMarker.visible = false;
    this.root.add(this.aimLine, this.aimCone, this.targetMarker);
  }

  setViewport(height: number, fov: number): void {
    this.sparks.setScale(height, fov);
    this.smoke.setScale(height, fov);
  }

  // ------------------------------------------------------------------ helpers
  private flash(x: number, y: number, z: number, size: number, color: number, life: number, rot = this.rnd() * Math.PI): void {
    const f = take(this.flashes);
    f.life = f.max = life;
    f.size0 = size;
    f.size1 = size * 0.6;
    f.opacity = 1;
    f.mat.color.set(color);
    f.mesh.position.set(x, z, y);
    f.mesh.rotation.set(0, rot, 0);
    f.mesh.visible = true;
  }

  ring(x: number, y: number, r0: number, r1: number, color: number, life: number, opacity = 1, h = 0.06): void {
    const r = take(this.rings);
    r.life = r.max = life;
    r.size0 = r0 * 2;
    r.size1 = r1 * 2;
    r.opacity = opacity;
    r.mat.color.set(color);
    r.mesh.position.set(x, h, -y);
    r.mesh.visible = true;
  }

  private light(x: number, y: number, color: number, peak: number, life: number): void {
    if (!this.lights.length) return;
    let l = this.lights[0]!;
    for (const c of this.lights) if (c.life < l.life) l = c;
    l.light.color.set(color);
    l.light.position.set(x, 2.2, -y);
    l.life = l.max = life;
    l.peak = this.reduceFlashes ? peak * 0.4 : peak;
  }

  private scorch(x: number, y: number, size: number): void {
    const s = take(this.scorches);
    s.life = s.max = 10;
    s.size0 = s.size1 = size;
    s.opacity = 0.85;
    s.mesh.position.set(x, 0.018 + this.rnd() * 0.004, -y);
    s.mesh.rotation.y = this.rnd() * Math.PI * 2;
    s.mesh.visible = true;
  }

  private spawnDebris(x: number, y: number, n: number, color: number, power: number, size = 0.14): void {
    for (let i = 0; i < n; i++) {
      if (this.debrisState.length >= 80) this.debrisState.shift();
      const a = this.rnd() * Math.PI * 2;
      const sp = power * (0.4 + this.rnd() * 0.8);
      this.debrisState.push({ x, y: 0.6 + this.rnd() * 0.5, z: -y, vx: Math.cos(a) * sp, vy: 2 + this.rnd() * power * 0.8, vz: Math.sin(a) * sp, rx: this.rnd() * 6, ry: this.rnd() * 6, life: 1.6 + this.rnd(), s: size * (0.6 + this.rnd() * 0.8), color });
    }
  }

  // ------------------------------------------------------------------ events
  handle(e: SimEvent, w: World, localId: number, hooks: VfxHooks): void {
    const p = (id: number): Player | undefined => w.players[id];
    switch (e.t) {
      case 'shot': {
        const m = hooks.muzzle(e.p, tmpP);
        const color = WEAPON_COLORS[e.weapon];
        const big = e.weapon === 'shock';
        this.flash(m.x, m.z, m.y, big ? 1.5 : 0.9, color, big ? 0.07 : 0.045, Math.atan2(-e.dy, e.dx));
        if (big) this.sparks.emit({ x: m.x, y: m.y, z: m.z, count: 10, speed: 9, dir: tmpS.set(e.dx, 0.05, -e.dy), spread: 0.35, life: 0.18, size: 0.22, color, color2: 0xffffff, drag: 6 });
        hooks.characterShot(e.p, big ? 1 : 0.35);
        if (e.p === localId) {
          hooks.kick(-e.dx, -e.dy, big ? 0.18 : 0.04);
          if (big) hooks.shake(0.12);
        }
        break;
      }
      case 'rail': {
        const b = take(this.beams);
        b.life = b.max = e.perfect ? 0.42 : 0.3;
        b.opacity = 1;
        b.x0 = e.x0;
        b.z0 = -e.y0;
        b.x1 = e.x1;
        b.z1 = -e.y1;
        b.width = 0.18 + e.charge * 0.28 + (e.perfect ? 0.18 : 0);
        b.mat.color.set(e.perfect ? PALETTE.orange : 0xbfe8ff);
        b.mesh.visible = true;
        const dx = e.x1 - e.x0;
        const dy = e.y1 - e.y0;
        const len = Math.hypot(dx, dy) || 1;
        // Sparks along the beam.
        const steps = Math.min(14, Math.floor(len / 1.5));
        for (let i = 0; i < steps; i++) {
          const k = i / steps;
          this.sparks.emit({ x: e.x0 + dx * k, y: SHOT_H, z: -(e.y0 + dy * k), count: 1, speed: 1.2, life: 0.35, size: 0.16, color: e.perfect ? PALETTE.orange : PALETTE.blue, drag: 3 });
        }
        const m = hooks.muzzle(e.p, tmpP);
        this.flash(m.x, m.z, m.y, 1.6, e.perfect ? PALETTE.orange : 0xffffff, 0.08, Math.atan2(-dy, dx));
        hooks.characterShot(e.p, 1);
        if (e.p === localId) {
          hooks.kick(-dx / len, -dy / len, 0.3);
          hooks.shake(e.perfect ? 0.3 : 0.18);
        }
        break;
      }
      case 'impact': {
        const color = e.target === 'wall' ? WEAPON_COLORS[e.weapon] : 0xffc27a;
        this.sparks.emit({ x: e.x, y: SHOT_H, z: -e.y, count: e.weapon === 'rail' ? 14 : 4, speed: 6, dir: tmpS.set(e.nx, 0.4, -e.ny), spread: 0.9, life: 0.28, size: 0.16, color, color2: 0xffffff, gravity: 9, drag: 2 });
        if (e.weapon === 'rail') this.flash(e.x, -e.y, SHOT_H, 1.2, 0xffffff, 0.08);
        if (e.target === 'crate') this.smoke.emit({ x: e.x, y: SHOT_H, z: -e.y, count: 1, speed: 0.6, life: 0.5, size: 0.5, sizeEnd: 0.9, color: 0x2a2520, drag: 2 });
        break;
      }
      case 'hit': {
        const t = p(e.target);
        if (!t) break;
        const color = e.crit ? PALETTE.orange : 0xffffff;
        this.sparks.emit({ x: e.x, y: SHOT_H, z: -e.y, count: e.crit ? 9 : 5, speed: 7, dir: tmpS.set(e.dx, 0.3, -e.dy), spread: 0.7, life: 0.25, size: e.crit ? 0.26 : 0.18, color, color2: PALETTE.red, gravity: 6, drag: 3 });
        if (e.source !== 'hazard') hooks.characterHit(e.target, e.dx, e.dy);
        if (e.target === localId) {
          hooks.shake(Math.min(0.45, 0.08 + e.amount / 120));
          hooks.kick(e.dx, e.dy, 0.12);
        }
        break;
      }
      case 'blocked':
      case 'spawnShield': {
        this.sparks.emit({ x: e.x, y: SHOT_H, z: -e.y, count: 6, speed: 5, life: 0.25, size: 0.2, color: PALETTE.blue, color2: 0xffffff, drag: 4 });
        if (e.t === 'blocked') hooks.characterShield(e.p);
        break;
      }
      case 'kill': {
        const v = p(e.victim);
        const big = e.victimThreat >= 3;
        this.sparks.emit({ x: e.x, y: 1.1, z: -e.y, count: big ? 70 : 40, speed: 8, up: 2, life: 0.7, size: 0.3, sizeEnd: 0.05, color: PALETTE.orange, color2: 0xffe0b0, gravity: 8, drag: 1.5, radius: 0.4 });
        this.smoke.emit({ x: e.x, y: 0.8, z: -e.y, count: 6, speed: 1.2, up: 0.6, life: 0.9, size: 1, sizeEnd: 2.2, color: 0x15171b, drag: 2 });
        this.ring(e.x, e.y, 0.3, big ? 5 : 3.2, PALETTE.orange, 0.45, 0.9);
        this.flash(e.x, -e.y, 1.1, big ? 4 : 2.6, PALETTE.orange, 0.12);
        this.light(e.x, e.y, PALETTE.orange, big ? 30 : 16, 0.35);
        this.spawnDebris(e.x, e.y, 6, v ? 0x3a4452 : 0x555555, 4, 0.12);
        hooks.characterDeath(e.victim);
        if (e.killer === localId) {
          hooks.shake(big ? 0.4 : 0.22);
        }
        if (e.victim === localId) hooks.shake(0.5);
        break;
      }
      case 'respawn': {
        this.ring(e.x, e.y, 2.2, 0.2, PALETTE.blue, 0.4, 0.9);
        this.sparks.emit({ x: e.x, y: 0.2, z: -e.y, count: 24, speed: 0.6, up: 5, life: 0.5, size: 0.18, color: PALETTE.blue, color2: 0xffffff, drag: 1, radius: 0.6 });
        hooks.characterSpawn(e.p);
        break;
      }
      case 'dash': {
        const pl = p(e.p);
        const color = pl && pl.overdriveTimer > 0 ? PALETTE.orange : e.surge ? PALETTE.orange : 0xbfe8ff;
        this.smoke.emit({ x: e.x, y: 0.15, z: -e.y, count: 5, speed: 2.2, dir: tmpS.set(-e.dx, 0.1, e.dy), spread: 0.8, life: 0.45, size: 0.6, sizeEnd: 1.4, color: 0x3a3f47, drag: 4 });
        this.sparks.emit({ x: e.x, y: 0.5, z: -e.y, count: e.surge ? 18 : 10, speed: 4, dir: tmpS.set(-e.dx, 0.2, e.dy), spread: 0.6, life: 0.3, size: 0.16, color, drag: 4 });
        hooks.characterDash(e.p, e.surge ? 0.2 : 0.16);
        break;
      }
      case 'perfectDodge': {
        this.ring(e.x, e.y, 0.4, 2.4, 0xbfe8ff, 0.35, 1);
        this.sparks.emit({ x: e.x, y: 1, z: -e.y, count: 16, speed: 3, life: 0.4, size: 0.2, color: 0xffffff, color2: PALETTE.blue, drag: 3, radius: 0.3 });
        break;
      }
      case 'overdriveStart': {
        this.ring(e.x, e.y, 0.5, 6, PALETTE.orange, 0.55, 1);
        this.ring(e.x, e.y, 0.3, 3.5, 0xffd2a0, 0.35, 0.9);
        this.sparks.emit({ x: e.x, y: 0.4, z: -e.y, count: 60, speed: 3, up: 7, life: 0.8, size: 0.3, sizeEnd: 0.05, color: PALETTE.orange, color2: 0xffe7c2, drag: 1.2, radius: 0.7 });
        this.flash(e.x, -e.y, 1.2, 5, PALETTE.orange, 0.18);
        this.light(e.x, e.y, PALETTE.orange, 40, 0.6);
        if (e.p === localId) {
          hooks.shake(0.35);
          hooks.pulse();
        }
        break;
      }
      case 'ability': {
        if (e.ability === 'repulse') {
          this.ring(e.x, e.y, 0.5, 4.2, 0xb36bff, 0.35, 1);
          this.ring(e.x, e.y, 0.3, 3.2, 0xffffff, 0.25, 0.6);
          this.sparks.emit({ x: e.x, y: 0.9, z: -e.y, count: 30, speed: 9, life: 0.35, size: 0.2, color: 0xb36bff, color2: 0xffffff, drag: 4 });
          if (e.p === localId) hooks.shake(0.2);
        } else if (e.ability === 'aegis') {
          this.sparks.emit({ x: e.x, y: 1, z: -e.y, count: 14, speed: 2, life: 0.35, size: 0.2, color: PALETTE.blue, drag: 3, radius: 0.5 });
        }
        break;
      }
      case 'explosion': {
        this.flash(e.x, -e.y, 1.2, 7, 0xffc36b, 0.16);
        this.ring(e.x, e.y, 0.5, e.radius * 1.3, 0xffa040, 0.45, 1);
        this.sparks.emit({ x: e.x, y: 0.8, z: -e.y, count: 70, speed: 11, up: 3, life: 0.6, size: 0.35, sizeEnd: 0.05, color: 0xffb347, color2: PALETTE.red, gravity: 10, drag: 2, radius: 0.5 });
        this.smoke.emit({ x: e.x, y: 0.8, z: -e.y, count: 14, speed: 2.5, up: 1.5, life: 1.6, size: 1.4, sizeEnd: 3.2, color: 0x16181c, color2: 0x2b2420, drag: 1.5, radius: 0.8 });
        this.spawnDebris(e.x, e.y, 14, 0xa82a2a, 7, 0.16);
        this.scorch(e.x, e.y, e.radius * 1.4);
        this.light(e.x, e.y, 0xff8a2a, 60, 0.5);
        const me = p(localId);
        if (me) {
          const d = Math.hypot(me.x - e.x, me.y - e.y);
          hooks.shake(Math.max(0, 0.7 - d / 18));
        }
        break;
      }
      case 'crateBroken': {
        this.spawnDebris(e.x, e.y, 10, 0x8a6a46, 4.5, 0.18);
        this.smoke.emit({ x: e.x, y: 0.6, z: -e.y, count: 8, speed: 1.6, up: 0.5, life: 1, size: 0.9, sizeEnd: 1.8, color: 0x2c2823, drag: 2, radius: 0.5 });
        this.sparks.emit({ x: e.x, y: 0.7, z: -e.y, count: 12, speed: 5, life: 0.4, size: 0.18, color: PALETTE.orange, gravity: 9, drag: 2 });
        break;
      }
      case 'barrelFuse': {
        const b = w.barrels[e.id];
        if (b) this.ring(b.x, b.y, 3.6, 3.4, PALETTE.red, 0.55, 0.8);
        break;
      }
      case 'pickup': {
        const color = e.kind === 'core' ? 0xffe0b0 : PALETTE.orange;
        this.sparks.emit({ x: e.x, y: 0.7, z: -e.y, count: e.kind === 'core' ? 50 : 10, speed: 2, up: 3, life: 0.5, size: 0.2, color, drag: 2, radius: 0.3 });
        if (e.kind === 'core') this.ring(e.x, e.y, 0.5, 4, PALETTE.orange, 0.5, 1);
        break;
      }
      case 'extractDone': {
        const pad = w.pads[e.pad];
        if (pad) {
          this.ring(pad.x, pad.y, 0.5, 5, PALETTE.blue, 0.6, 1);
          this.sparks.emit({ x: pad.x, y: 0.3, z: -pad.y, count: 60, speed: 1, up: 9, life: 0.9, size: 0.25, color: PALETTE.blue, color2: 0xffffff, drag: 0.8, radius: 1.4 });
          this.light(pad.x, pad.y, PALETTE.blue, 35, 0.6);
        }
        break;
      }
      case 'padOpen': {
        const pad = w.pads[e.pad];
        if (pad) this.ring(pad.x, pad.y, 0.5, 3, PALETTE.blue, 0.5, 0.8);
        break;
      }
      case 'overheat': {
        const pl = p(e.p);
        if (pl) this.smoke.emit({ x: pl.x, y: 1.3, z: -pl.y, count: 6, speed: 0.8, up: 1.2, life: 0.8, size: 0.4, sizeEnd: 1, color: 0x50555c, drag: 1.5 });
        break;
      }
      case 'dynamicEvent': {
        if (e.id === 'core' && e.phase === 'start' && e.x !== undefined && e.y !== undefined) {
          this.ring(e.x, e.y, 0.5, 6, PALETTE.orange, 0.6, 1);
          this.light(e.x, e.y, PALETTE.orange, 40, 0.8);
        }
        break;
      }
      default:
        break;
    }
  }

  // ------------------------------------------------------------------ per-frame
  update(dt: number, w: World, alpha: number, localId: number): void {
    this.time += dt;
    this.sparks.update(dt);
    this.smoke.update(dt);

    // Projectiles (interpolated).
    let n = 0;
    for (const pr of w.projectiles) {
      if (!pr.active || n >= 320) continue;
      const x = pr.prevX + (pr.x - pr.prevX) * alpha;
      const y = pr.prevY + (pr.y - pr.prevY) * alpha;
      const def = WEAPONS[pr.weapon];
      const len = Math.min(def.tracerLength, pr.traveled + 0.2);
      const ang = Math.atan2(pr.vy, pr.vx);
      tmpQ.setFromAxisAngle(UP, ang);
      tmpP.set(x, SHOT_H, -y);
      const width = pr.weapon === 'shock' ? 0.16 : 0.2;
      tmpS.set(len, 1, width);
      tmpM.compose(tmpP, tmpQ, tmpS);
      this.tracers.setMatrixAt(n, tmpM);
      tmpS.set(0.55, 1, 0.55);
      tmpM.compose(tmpP, tmpQ, tmpS);
      this.heads.setMatrixAt(n, tmpM);
      const col = pr.dashBoosted ? 0xffffff : WEAPON_COLORS[pr.weapon];
      this.tracers.setColorAt(n, tmpC.set(col));
      this.heads.setColorAt(n, tmpC.set(col));
      n++;
    }
    this.tracers.count = n;
    this.heads.count = n;
    this.tracers.instanceMatrix.needsUpdate = true;
    this.heads.instanceMatrix.needsUpdate = true;
    if (this.tracers.instanceColor) this.tracers.instanceColor.needsUpdate = true;
    if (this.heads.instanceColor) this.heads.instanceColor.needsUpdate = true;

    // Timed flat effects.
    for (const f of this.flashes) {
      if (f.life <= 0) continue;
      f.life -= dt;
      const k = Math.max(0, f.life / f.max);
      const s = f.size1 + (f.size0 - f.size1) * k;
      f.mesh.scale.set(s, 1, s * 0.75);
      f.mat.opacity = k * (this.reduceFlashes ? 0.5 : 1);
      if (f.life <= 0) f.mesh.visible = false;
    }
    for (const r of this.rings) {
      if (r.life <= 0) continue;
      r.life -= dt;
      const k = Math.max(0, r.life / r.max);
      const e = 1 - k * k;
      const s = r.size0 + (r.size1 - r.size0) * e;
      r.mesh.scale.set(s, 1, s);
      r.mat.opacity = k * r.opacity;
      if (r.life <= 0) r.mesh.visible = false;
    }
    for (const b of this.beams) {
      if (b.life <= 0) continue;
      b.life -= dt;
      const k = Math.max(0, b.life / b.max);
      const dx = b.x1 - b.x0;
      const dz = b.z1 - b.z0;
      const len = Math.hypot(dx, dz);
      b.mesh.position.set((b.x0 + b.x1) / 2, SHOT_H, (b.z0 + b.z1) / 2);
      b.mesh.rotation.set(0, Math.atan2(-dz, dx), 0);
      b.mesh.scale.set(len, 1, b.width * (0.4 + 0.6 * k));
      b.mat.opacity = k;
      if (b.life <= 0) b.mesh.visible = false;
    }
    for (const s of this.scorches) {
      if (s.life <= 0) continue;
      s.life -= dt;
      s.mesh.scale.set(s.size0, 1, s.size0);
      s.mat.opacity = Math.min(0.85, s.life / 2);
      if (s.life <= 0) s.mesh.visible = false;
    }
    for (const l of this.lights) {
      if (l.life <= 0) {
        l.light.intensity = 0;
        continue;
      }
      l.life -= dt;
      const k = Math.max(0, l.life / l.max);
      l.light.intensity = l.peak * k * k;
    }

    // Debris physics.
    let dn = 0;
    for (let i = this.debrisState.length - 1; i >= 0; i--) {
      const d = this.debrisState[i]!;
      d.life -= dt;
      if (d.life <= 0) {
        this.debrisState.splice(i, 1);
        continue;
      }
      d.vy -= 18 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      if (d.y < d.s * 0.5) {
        d.y = d.s * 0.5;
        d.vy = Math.abs(d.vy) * 0.3;
        d.vx *= 0.6;
        d.vz *= 0.6;
      }
      d.rx += d.vx * dt * 2;
      d.ry += d.vz * dt * 2;
    }
    for (const d of this.debrisState) {
      if (dn >= 80) break;
      tmpQ.setFromEuler(tmpE.set(d.rx, d.ry, 0));
      const s = d.s * Math.min(1, d.life * 2);
      tmpS.set(s, s, s);
      tmpP.set(d.x, d.y, d.z);
      tmpM.compose(tmpP, tmpQ, tmpS);
      this.debris.setMatrixAt(dn, tmpM);
      this.debris.setColorAt(dn, tmpC.set(d.color));
      dn++;
    }
    this.debris.count = dn;
    this.debris.instanceMatrix.needsUpdate = true;
    if (this.debris.instanceColor) this.debris.instanceColor.needsUpdate = true;

    // Rail lasers (telegraph): your own is white, opponents' are red.
    let li = 0;
    for (const pl of w.players) {
      if (li >= this.lasers.length) break;
      if (!pl.alive || pl.charge < 0 || !WEAPONS[pl.weapon].charge) continue;
      const def = WEAPONS[pl.weapon];
      const ch = def.charge!;
      const k = Math.min(1, pl.charge / ch.time);
      const x = pl.prevX + (pl.x - pl.prevX) * alpha;
      const y = pl.prevY + (pl.y - pl.prevY) * alpha;
      const dx = Math.cos(pl.aim);
      const dy = Math.sin(pl.aim);
      w.physics.raycast(x, y, dx * def.range, dy * def.range, 0.05, this.hit);
      const len = def.range * this.hit.t;
      const m = this.lasers[li++]!;
      m.visible = true;
      m.position.set(x + dx * 0.4, SHOT_H, -(y + dy * 0.4));
      m.rotation.set(0, Math.atan2(dy, dx), 0);
      m.scale.set(len, 1, 0.06 + k * 0.08);
      const mat = m.material as THREE.MeshBasicMaterial;
      const perfect = pl.charge >= ch.time && pl.charge <= ch.time + ch.perfectWindow;
      mat.color.set(pl.id === localId ? (perfect ? PALETTE.orange : 0xffffff) : PALETTE.red);
      mat.opacity = 0.25 + k * 0.6 + (perfect ? 0.2 * Math.sin(this.time * 40) : 0);
    }
    for (; li < this.lasers.length; li++) this.lasers[li]!.visible = false;

    // Ambient embers: overdrive and high threat.
    this.emberAcc += dt;
    if (this.emberAcc > 0.05) {
      this.emberAcc = 0;
      for (const pl of w.players) {
        if (!pl.alive) continue;
        const od = pl.overdriveTimer > 0;
        if (!od && pl.threat < 3) continue;
        const n2 = od ? 3 : pl.threat - 2;
        this.sparks.emit({ x: pl.x, y: 0.6, z: -pl.y, count: n2, speed: 0.5, up: od ? 3.5 : 1.8, life: 0.6, size: od ? 0.24 : 0.16, color: PALETTE.orange, color2: pl.threat >= 5 ? PALETTE.red : 0xffd2a0, drag: 1, radius: 0.5 });
      }
    }
  }

  /** Aim indicator for the local player. */
  updateAim(pl: Player | undefined, aiming: boolean, firing: boolean, x: number, y: number, target: Player | null): void {
    this.targetMarker.visible = false;
    if (target && target.alive) {
      this.targetMarker.visible = true;
      this.targetMarker.position.set(target.x, 0.05, -target.y);
      this.targetMarker.rotation.y = this.time * 2;
    }
    if (!pl || !pl.alive || !aiming) {
      this.aimLine.visible = false;
      this.aimCone.visible = false;
      return;
    }
    const def = WEAPONS[pl.weapon];
    const dx = Math.cos(pl.aim);
    const dy = Math.sin(pl.aim);
    const color = firing ? PALETTE.orange : 0xffffff;
    if (def.pellets > 1) {
      const spread = ((def.spreadDeg + def.moveSpreadDeg * 0.5) * Math.PI) / 180;
      if (this.aimConeSpread !== spread) {
        this.aimConeSpread = spread;
        this.aimCone.geometry.dispose();
        const g = new THREE.CircleGeometry(def.range, 24, -spread / 2, spread);
        g.rotateX(-Math.PI / 2);
        this.aimCone.geometry = g;
      }
      this.aimCone.visible = true;
      this.aimLine.visible = false;
      this.aimCone.position.set(x, 0.05, -y);
      this.aimCone.rotation.y = pl.aim;
      (this.aimCone.material as THREE.MeshBasicMaterial).color.set(color);
    } else {
      this.aimCone.visible = false;
      this.aimLine.visible = !def.charge || pl.charge < 0;
      this.aimLine.position.set(x + dx * 0.5, 0.05, -(y + dy * 0.5));
      this.aimLine.rotation.set(0, Math.atan2(dy, dx), 0);
      this.aimLine.scale.set(def.range - 0.5, 1, 0.42);
      (this.aimLine.material as THREE.MeshBasicMaterial).color.set(color);
    }
  }

  clear(): void {
    this.sparks.clear();
    this.smoke.clear();
    this.debrisState.length = 0;
    for (const list of [this.flashes, this.rings, this.beams, this.scorches]) for (const f of list) {
      f.life = 0;
      f.mesh.visible = false;
    }
  }
}
