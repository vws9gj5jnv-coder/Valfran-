/**
 * Procedural character model + animation.
 *
 * Draw-call budget per character ≈ 10 (merged parts per material).
 * Lower body yaws toward movement, upper body toward aim (twin-stick read),
 * with a speed-synced walk cycle, lean into acceleration, weapon recoil,
 * dash stretch, hit flash and afterimages.
 */
import * as THREE from 'three';
import { angleDiff, clamp, dampAngle } from '../core/math';
import { CHARACTERS, type CharacterId } from '../config/characters';
import type { WeaponId } from '../config/weapons';
import { merge } from './geometry';
import { additive, PALETTE } from './materials';
import { weaponGeometry } from './models';
import { getTextures } from './textures';

const SCALE = 1.18;

function box(w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, rz = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function capsule(r: number, len: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.CapsuleGeometry(r, len, 3, 8);
  g.translate(x, y, z);
  return g;
}

interface Parts {
  hipsPanel: THREE.BufferGeometry;
  hipsSuit: THREE.BufferGeometry;
  legPanel: THREE.BufferGeometry;
  legSuit: THREE.BufferGeometry;
  panel: THREE.BufferGeometry;
  suit: THREE.BufferGeometry;
  accent: THREE.BufferGeometry;
  visor: THREE.BufferGeometry;
  ghost: THREE.BufferGeometry;
}

const partCache = new Map<CharacterId, Parts>();

/** Tapered "V" block (4-sided cylinder rotated 45°): heroic chest / thigh plates. */
function taper(top: number, bottom: number, h: number, depth: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(top, bottom, h, 4, 1);
  g.rotateY(Math.PI / 4);
  g.scale(1, 1, depth);
  g.translate(x, y, z);
  return g;
}

function dome(r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(r, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
  g.scale(sx, sy, sz);
  g.translate(x, y, z);
  return g;
}

function buildParts(id: CharacterId): Parts {
  const hit = partCache.get(id);
  if (hit) return hit;
  const b = CHARACTERS[id].build;
  const sh = b.shoulder;
  const k = b.bulk;
  const panel: THREE.BufferGeometry[] = [];
  const suit: THREE.BufferGeometry[] = [];
  const accent: THREE.BufferGeometry[] = [];
  const visor: THREE.BufferGeometry[] = [];

  // Core: mechanical waist, V-shaped chest, collar.
  suit.push(capsule(0.13 * k, 0.12, 0, 1.03, 0));
  panel.push(taper(0.34 * k, 0.24 * k, 0.36, 0.62, 0, 1.3, 0));
  panel.push(box(0.2 * k, 0.12, 0.04, 0, 1.12, -0.13 * k)); // abdominal plate
  accent.push(box(0.04, 0.2, 0.02, 0, 1.3, -0.19 * k));
  accent.push(box(0.16 * k, 0.025, 0.02, 0, 1.4, -0.18 * k));
  suit.push(new THREE.CylinderGeometry(0.07, 0.09, 0.1, 10).translate(0, 1.5, 0));
  // Pauldrons (domed) + arms reaching the weapon.
  for (const sgn of [-1, 1]) {
    const px = sgn * (0.27 * k + 0.05 * sh);
    panel.push(dome(0.13 * sh, px, 1.4, 0, 1.1, 0.9, 1.15));
    accent.push(box(0.03, 0.03, 0.18 * sh, px + sgn * 0.1 * sh, 1.43, 0));
    suit.push(capsule(0.06 * k, 0.2, px, 1.22, -0.06));
  }
  // Forearm gauntlets converge on the grip.
  panel.push(box(0.1, 0.1, 0.26, 0.15, 1.1, -0.28, 0.25));
  panel.push(box(0.1, 0.1, 0.26, -0.1, 1.12, -0.33, 0.25));
  // Backpack power cell.
  suit.push(box(0.28 * k, 0.34, 0.12, 0, 1.26, 0.19 * k));
  panel.push(box(0.22 * k, 0.26, 0.04, 0, 1.28, 0.26 * k));
  accent.push(box(0.05, 0.22, 0.02, -0.06 * k, 1.28, 0.285 * k));
  accent.push(box(0.05, 0.22, 0.02, 0.06 * k, 1.28, 0.285 * k));
  // Helmet.
  if (id === 'titan') {
    panel.push(box(0.27, 0.25, 0.28, 0, 1.64, 0));
    panel.push(box(0.31, 0.06, 0.3, 0, 1.78, 0.01));
    visor.push(box(0.23, 0.06, 0.02, 0, 1.66, -0.145));
  } else {
    const head = new THREE.IcosahedronGeometry(0.15, 2);
    head.scale(0.95, 1.08, 1.05);
    head.translate(0, 1.64, 0);
    panel.push(head);
    const band = new THREE.TorusGeometry(0.148, 0.03, 6, 20, Math.PI * 0.9);
    band.rotateX(Math.PI / 2);
    band.rotateY(Math.PI * 0.55);
    band.translate(0, 1.64, 0);
    visor.push(band);
  }
  if (id === 'bolt') {
    accent.push(box(0.025, 0.07, 0.3, 0, 1.8, 0.03)); // crest fin
    panel.push(box(0.02, 0.05, 0.22, 0.13, 1.7, 0.1, 0.35, -0.3));
    panel.push(box(0.02, 0.05, 0.22, -0.13, 1.7, 0.1, 0.35, 0.3));
  }
  if (id === 'pulse') {
    const halo = new THREE.TorusGeometry(0.27, 0.025, 6, 32);
    halo.translate(0, 1.38, 0.33);
    accent.push(halo);
    accent.push(new THREE.SphereGeometry(0.06, 10, 8).translate(0, 1.38, 0.33));
    for (const sgn of [-1, 1]) accent.push(box(0.02, 0.02, 0.12, sgn * 0.19, 1.38, 0.33));
  }
  if (id === 'titan') {
    panel.push(box(0.09, 0.24, 0.38, -0.32 * k, 1.06, -0.15)); // forearm shield emitter
    accent.push(box(0.02, 0.18, 0.3, -0.37 * k, 1.06, -0.15));
  }

  // Hips & legs (pivot at hip height y = 0.86).
  const hipsSuit = merge([box(0.3 * k, 0.16, 0.2 * k, 0, 0.88, 0)]);
  const hipsPanel = merge([box(0.36 * k, 0.07, 0.24 * k, 0, 0.96, 0), box(0.1 * k, 0.16, 0.05, 0.12 * k, 0.86, -0.12 * k), box(0.1 * k, 0.16, 0.05, -0.12 * k, 0.86, -0.12 * k)]);
  const legSuit = merge([capsule(0.085 * k, 0.28, 0, -0.22, 0), capsule(0.07 * k, 0.28, 0, -0.6, 0.02)]);
  const legPanel = merge([
    taper(0.11 * k, 0.08 * k, 0.26, 0.75, 0, -0.2, -0.03), // thigh plate
    box(0.13 * k, 0.11, 0.08, 0, -0.42, -0.08), // knee
    box(0.1 * k, 0.24, 0.06, 0, -0.6, -0.06), // shin guard
    box(0.14 * k, 0.1, 0.27, 0, -0.81, -0.05), // boot
  ]);
  const ghost = merge([...panel.map((g) => g.clone()), ...suit.map((g) => g.clone()), hipsSuit.clone()]);
  const parts: Parts = { hipsPanel, hipsSuit, legPanel, legSuit, panel: merge(panel), suit: merge(suit), accent: merge(accent), visor: merge(visor), ghost };
  partCache.set(id, parts);
  return parts;
}

/** Armour panel colours: light, cold plates read well over the dark floor. */
const PANEL_COLORS: Record<CharacterId, number> = { bolt: 0xc4ccd6, titan: 0x6f7c8c, pulse: 0x9a92ab };
const SUIT_COLOR = 0x1f2329;

export class CharacterView {
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly lower = new THREE.Group();
  private readonly upper = new THREE.Group();
  private readonly legL: THREE.Group;
  private readonly legR: THREE.Group;
  private readonly suitMat: THREE.MeshStandardMaterial;
  private readonly weaponGroup = new THREE.Group();
  private weaponBody: THREE.Mesh | null = null;
  private weaponGlow: THREE.Mesh | null = null;
  private weaponId: WeaponId | null = null;
  private muzzleZ = -0.8;
  readonly armorMat: THREE.MeshStandardMaterial;
  readonly accentMat: THREE.MeshStandardMaterial;
  private readonly visorMat: THREE.MeshStandardMaterial;
  private readonly weaponMat: THREE.MeshStandardMaterial;
  private readonly weaponGlowMat: THREE.MeshStandardMaterial;
  readonly ring: THREE.Mesh;
  private readonly ringMat: THREE.MeshBasicMaterial;
  private readonly aura: THREE.Mesh;
  private readonly auraMat: THREE.MeshBasicMaterial;
  private readonly pillar: THREE.Mesh;
  private readonly pillarMat: THREE.MeshBasicMaterial;
  private readonly shadow: THREE.Mesh;
  private readonly shield: THREE.Mesh;
  private readonly shieldMat: THREE.MeshBasicMaterial;
  private readonly bubble: THREE.Mesh;
  private readonly bubbleMat: THREE.MeshBasicMaterial;
  private readonly ghosts: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; life: number }[] = [];
  private ghostTimer = 0;
  private nextGhost = 0;
  readonly accent: number;
  readonly character: CharacterId;
  private phase = 0;
  private legYaw = 0;
  private aimYaw = 0;
  private leanX = 0;
  private leanZ = 0;
  private recoil = 0;
  private flash = 0;
  private spawnAnim = 1;
  private deathAnim = 0;
  private prevVx = 0;
  private prevVy = 0;
  private shieldPulse = 0;

  constructor(character: CharacterId, isLocal: boolean) {
    this.character = character;
    const def = CHARACTERS[character];
    this.accent = def.accent;
    const p = buildParts(character);
    this.armorMat = new THREE.MeshStandardMaterial({ color: PANEL_COLORS[character], roughness: 0.38, metalness: 0.55, emissive: 0x000000 });
    const suitMat = new THREE.MeshStandardMaterial({ color: SUIT_COLOR, roughness: 0.6, metalness: 0.4 });
    this.suitMat = suitMat;
    this.accentMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: def.accent, emissiveIntensity: 2.2, roughness: 1 });
    this.visorMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xdff6ff, emissiveIntensity: 2.6 });
    this.weaponMat = new THREE.MeshStandardMaterial({ color: 0x2b3038, roughness: 0.35, metalness: 0.85 });
    this.weaponGlowMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: def.accent, emissiveIntensity: 2.4 });

    const hipsA = new THREE.Mesh(p.hipsPanel, this.armorMat);
    const hipsB = new THREE.Mesh(p.hipsSuit, suitMat);
    this.legL = new THREE.Group();
    this.legR = new THREE.Group();
    for (const leg of [this.legL, this.legR]) leg.add(new THREE.Mesh(p.legSuit, suitMat), new THREE.Mesh(p.legPanel, this.armorMat));
    this.legL.position.set(-0.1 * def.build.bulk, 0.86, 0);
    this.legR.position.set(0.1 * def.build.bulk, 0.86, 0);
    this.lower.add(hipsA, hipsB, this.legL, this.legR);
    const armor = new THREE.Mesh(p.panel, this.armorMat);
    const trim = new THREE.Mesh(p.suit, suitMat);
    const acc = new THREE.Mesh(p.accent, this.accentMat);
    const vis = new THREE.Mesh(p.visor, this.visorMat);
    this.upper.add(armor, trim, acc, vis, this.weaponGroup);
    this.weaponGroup.position.set(0.04, 1.1, -0.3);
    for (const m of [hipsA, hipsB, armor, trim, ...this.legL.children, ...this.legR.children]) (m as THREE.Mesh).castShadow = true;
    this.body.add(this.lower, this.upper);
    this.body.scale.setScalar(SCALE);
    this.root.add(this.body);

    const tx = getTextures();
    // Ground indicator: blue for you, red for opponents (plus shape cue: you get a direction notch).
    this.ringMat = additive(tx.ring, isLocal ? PALETTE.blue : PALETTE.red, isLocal ? 0.9 : 0.7);
    this.ring = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7).rotateX(-Math.PI / 2), this.ringMat);
    this.ring.position.y = 0.03;
    this.root.add(this.ring);
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tx.scorch, transparent: true, opacity: 0.55, depthWrite: false }));
    this.shadow.position.y = 0.02;
    this.root.add(this.shadow);
    this.auraMat = additive(tx.glow, PALETTE.orange, 0);
    this.aura = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4).rotateX(-Math.PI / 2), this.auraMat);
    this.aura.position.y = 0.035;
    this.root.add(this.aura);
    this.pillarMat = additive(tx.beam, PALETTE.orange, 0);
    this.pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.75, 6, 18, 1, true), this.pillarMat);
    this.pillar.position.y = 3;
    this.pillar.visible = false;
    this.root.add(this.pillar);
    this.shieldMat = additive(tx.beam, PALETTE.blue, 0.55);
    const shieldGeo = new THREE.CylinderGeometry(1.05, 1.05, 1.9, 20, 1, true, -1.13, 2.27);
    shieldGeo.translate(0, 0.95, 0);
    this.shield = new THREE.Mesh(shieldGeo, this.shieldMat);
    this.shield.visible = false;
    this.root.add(this.shield);
    this.bubbleMat = additive(tx.glow, 0xbfe9ff, 0.35);
    this.bubble = new THREE.Mesh(new THREE.IcosahedronGeometry(1.1, 2), this.bubbleMat);
    this.bubble.position.y = 1;
    this.bubble.visible = false;
    this.root.add(this.bubble);
    for (let i = 0; i < 5; i++) {
      const mat = additive(null, def.accent, 0);
      const mesh = new THREE.Mesh(p.ghost, mat);
      mesh.visible = false;
      mesh.scale.setScalar(SCALE);
      this.ghosts.push({ mesh, mat, life: 0 });
    }
  }

  /** Ghost meshes live in world space; the renderer adds them to the scene. */
  get ghostMeshes(): THREE.Mesh[] {
    return this.ghosts.map((g) => g.mesh);
  }

  setWeapon(id: WeaponId): void {
    if (this.weaponId === id) return;
    this.weaponId = id;
    const g = weaponGeometry(id);
    if (this.weaponBody) this.weaponGroup.remove(this.weaponBody, this.weaponGlow!);
    this.weaponBody = new THREE.Mesh(g.body, this.weaponMat);
    this.weaponGlow = new THREE.Mesh(g.glow, this.weaponGlowMat);
    this.weaponBody.castShadow = true;
    this.weaponGroup.add(this.weaponBody, this.weaponGlow);
    this.muzzleZ = g.muzzle;
  }

  /** World-space muzzle position (for flashes / tracers). */
  muzzleWorld(out: THREE.Vector3): THREE.Vector3 {
    out.set(0, 0, this.muzzleZ);
    return this.weaponGroup.localToWorld(out);
  }

  onShot(strength: number): void {
    this.recoil = Math.min(1, this.recoil + strength);
  }

  onHit(): void {
    this.flash = 1;
  }

  onShieldBlock(): void {
    this.shieldPulse = 1;
  }

  onSpawn(): void {
    this.spawnAnim = 0;
    this.deathAnim = 0;
  }

  onDeath(): void {
    this.deathAnim = 0.001;
  }

  startGhosts(duration: number): void {
    this.ghostTimer = duration;
    this.nextGhost = 0;
  }

  update(
    dt: number,
    s: {
      x: number;
      y: number;
      vx: number;
      vy: number;
      aim: number;
      alive: boolean;
      dashing: boolean;
      threat: number;
      overdrive: boolean;
      shield: boolean;
      invuln: boolean;
      charge: number;
      hidden: boolean;
    },
    time: number,
    reduceFlashes: boolean,
  ): void {
    const root = this.root;
    root.position.set(s.x, 0, -s.y);

    // Death / spawn animations.
    if (!s.alive) {
      if (this.deathAnim > 0 && this.deathAnim < 1) {
        this.deathAnim = Math.min(1, this.deathAnim + dt * 5);
        const k = 1 - this.deathAnim;
        this.body.scale.set(SCALE * (1 + this.deathAnim * 0.4), SCALE * k, SCALE * (1 + this.deathAnim * 0.4));
        root.visible = true;
      } else {
        root.visible = false;
      }
      this.updateGhosts(dt, s);
      return;
    }
    root.visible = !s.hidden;
    if (this.spawnAnim < 1) this.spawnAnim = Math.min(1, this.spawnAnim + dt * 4);
    const spawnK = 1 - Math.pow(1 - this.spawnAnim, 3);

    const speed = Math.hypot(s.vx, s.vy);
    const ratio = clamp(speed / 6, 0, 1.6);
    // Walk cycle: phase advances with distance travelled.
    this.phase += speed * dt * 2.1;
    const moveAngle = Math.atan2(s.vy, s.vx);
    let legTarget = this.legYaw;
    let back = 1;
    if (speed > 0.4) {
      const d = angleDiff(s.aim, moveAngle);
      if (Math.abs(d) > Math.PI / 2) {
        legTarget = moveAngle + Math.PI;
        back = -1;
      } else {
        legTarget = moveAngle;
      }
      // Never twist more than ~70° between hips and chest.
      const twist = angleDiff(s.aim, legTarget);
      if (Math.abs(twist) > 1.2) legTarget = s.aim + Math.sign(twist) * 1.2;
    } else {
      legTarget = s.aim;
    }
    this.legYaw = dampAngle(this.legYaw, legTarget, 14, dt);
    this.aimYaw = dampAngle(this.aimYaw, s.aim, 28, dt);
    this.lower.rotation.y = this.legYaw - Math.PI / 2;
    // Lower and upper body are siblings: each gets an absolute yaw.
    this.upper.rotation.y = this.aimYaw - Math.PI / 2;

    const swing = Math.sin(this.phase) * 0.65 * Math.min(1, ratio) * back;
    this.legL.rotation.x = swing;
    this.legR.rotation.x = -swing;
    const bob = Math.abs(Math.sin(this.phase)) * 0.045 * Math.min(1, ratio);
    // Idle breathing so a standing agent never looks frozen.
    const idle = ratio < 0.08 ? Math.sin(time * 2.2) * 0.012 : 0;
    this.body.position.y = bob + idle;
    this.upper.rotation.x = ratio < 0.08 ? Math.sin(time * 1.1) * 0.025 : 0;

    // Lean into acceleration (world → local via the aim yaw).
    const ax = (s.vx - this.prevVx) / Math.max(dt, 1e-3);
    const ay = (s.vy - this.prevVy) / Math.max(dt, 1e-3);
    this.prevVx = s.vx;
    this.prevVy = s.vy;
    const leanAmt = s.dashing ? 0.32 : 0.12;
    const fx = s.dashing ? s.vx / Math.max(speed, 1e-3) : clamp(ax / 60, -1, 1) + (s.vx / 6) * 0.6;
    const fy = s.dashing ? s.vy / Math.max(speed, 1e-3) : clamp(ay / 60, -1, 1) + (s.vy / 6) * 0.6;
    // Tilt around the world axis perpendicular to the lean direction.
    this.leanX += (-fy * leanAmt - this.leanX) * Math.min(1, dt * 12);
    this.leanZ += (-fx * leanAmt - this.leanZ) * Math.min(1, dt * 12);
    this.body.rotation.set(this.leanX, 0, this.leanZ);

    // Dash stretch / squash.
    const stretch = s.dashing ? 1.12 : 1;
    const sk = SCALE * spawnK;
    this.body.scale.set(sk / Math.sqrt(stretch), sk * (s.dashing ? 0.92 : 1), sk / Math.sqrt(stretch));

    // Recoil kick.
    this.recoil = Math.max(0, this.recoil - dt * 9);
    this.weaponGroup.position.z = -0.3 + this.recoil * 0.12;
    this.upper.position.z = 0;

    // Hit flash.
    this.flash = Math.max(0, this.flash - dt * 10);
    const fl = reduceFlashes ? this.flash * 0.4 : this.flash;
    this.armorMat.emissive.setRGB(fl, fl * 0.95, fl * 0.9);

    // Overdrive: accents burn brighter and shift to signature orange.
    const od = s.overdrive;
    this.accentMat.emissive.set(od ? PALETTE.orange : this.accent);
    this.accentMat.emissiveIntensity = od ? 4 + Math.sin(time * 18) * (reduceFlashes ? 0.3 : 1.2) : 2.2;
    this.weaponGlowMat.emissive.set(od ? PALETTE.orange : this.accent);
    this.weaponGlowMat.emissiveIntensity = 2.4 + s.charge * 6;

    // Threat aura (escalates per level; Overlord gets a light pillar).
    const lvl = s.threat;
    const auraOpacity = od ? 0.9 : [0, 0.18, 0.28, 0.4, 0.55, 0.75][lvl] ?? 0;
    this.auraMat.opacity = auraOpacity * (0.85 + 0.15 * Math.sin(time * 5));
    this.auraMat.color.set(lvl >= 4 ? 0xff5a1f : PALETTE.orange);
    this.aura.scale.setScalar(0.8 + lvl * 0.12 + (od ? 0.35 : 0));
    this.pillar.visible = lvl >= 5 || od;
    this.pillarMat.opacity = (lvl >= 5 ? 0.35 : 0) + (od ? 0.3 : 0);
    this.pillar.rotation.y = time;

    this.ring.rotation.y = this.aimYaw - Math.PI / 2;

    // TITAN shield arc.
    this.shield.visible = s.shield;
    if (s.shield) {
      this.shield.rotation.y = this.aimYaw - Math.PI / 2 + Math.PI;
      this.shieldPulse = Math.max(0, this.shieldPulse - dt * 6);
      this.shieldMat.opacity = 0.45 + this.shieldPulse * 0.5 + Math.sin(time * 20) * 0.05;
    }
    // Spawn protection bubble.
    this.bubble.visible = s.invuln;
    if (s.invuln) {
      this.bubble.rotation.y = time * 1.5;
      this.bubbleMat.opacity = 0.22 + Math.sin(time * 9) * 0.06;
    }

    // Afterimages while dashing.
    if (this.ghostTimer > 0) {
      this.ghostTimer -= dt;
      this.nextGhost -= dt;
      if (this.nextGhost <= 0) {
        this.nextGhost = 0.028;
        const g = this.ghosts.find((x) => x.life <= 0);
        if (g) {
          g.life = 1;
          g.mesh.position.set(s.x, 0, -s.y);
          g.mesh.rotation.y = this.aimYaw - Math.PI / 2;
          g.mesh.visible = true;
          g.mat.color.set(od ? PALETTE.orange : this.accent);
        }
      }
    }
    this.updateGhosts(dt, s);
  }

  private updateGhosts(dt: number, _s: { overdrive: boolean }): void {
    for (const g of this.ghosts) {
      if (g.life <= 0) continue;
      g.life -= dt * 4;
      g.mat.opacity = Math.max(0, g.life) * 0.55;
      if (g.life <= 0) g.mesh.visible = false;
    }
  }

  dispose(): void {
    this.armorMat.dispose();
    this.suitMat.dispose();
    this.accentMat.dispose();
  }
}
