/**
 * Realistic procedural operators.
 *
 * Each agent is a skinned human (18-bone skeleton, ~7.5 heads tall) in
 * tactical sci-fi gear: fabric under-suit with muscle-shaped limbs (lathe
 * profiles), plate carrier, pouches, pauldrons, knee/elbow pads, gloves,
 * boots and a sealed helmet with a reflective visor. Materials are PBR with
 * procedural normal / roughness maps. Joints use blended skin weights so
 * elbows and knees bend smoothly.
 *
 * Draw calls per agent: 5 skinned meshes (armour, suit, gear, accent, visor)
 * + weapon (2) + ground decals.
 *
 * Animation is fully procedural: speed-synced gait with knee flexion and
 * foot pitch, pelvis bob/roll/sway, hips toward movement and chest toward aim
 * (twist distributed over spine + chest), two-handed weapon hold solved with
 * analytic 2-bone IK (recoil drives the hands), hit flinch, dash crouch,
 * idle breathing, and a directional fall on death.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { angleDiff, clamp, clamp01, dampAngle } from '../core/math';
import { CHARACTERS, type CharacterId } from '../config/characters';
import type { WeaponId } from '../config/weapons';
import { merge } from './geometry';
import { additive, PALETTE } from './materials';
import { weaponGeometry } from './models';
import { getTextures } from './textures';
import { operatorMaps } from './charTextures';

/** Slightly larger than life: realistic proportions stay readable from the top-down camera. */
const SCALE = 1.22;

const BONES = ['root', 'hips', 'spine', 'chest', 'neck', 'head', 'uaL', 'faL', 'handL', 'uaR', 'faR', 'handR', 'thL', 'shL', 'ftL', 'thR', 'shR', 'ftR'] as const;
type BoneName = (typeof BONES)[number];
const BI = Object.fromEntries(BONES.map((n, i) => [n, i])) as Record<BoneName, number>;

type MatSlot = 'armor' | 'suit' | 'gear' | 'accent' | 'visor';
const SLOTS: MatSlot[] = ['armor', 'suit', 'gear', 'accent', 'visor'];

// ------------------------------------------------------------------ proportions
interface Dims {
  H: number;
  bulk: number;
  sh: number;
  hipY: number;
  spine: number;
  chest: number;
  neck: number;
  head: number;
  sx: number;
  shY: number;
  ua: number;
  fa: number;
  hx: number;
  hipDrop: number;
  thigh: number;
  shin: number;
}

function dims(id: CharacterId): Dims {
  const b = CHARACTERS[id].build;
  const H = b.height;
  return {
    H,
    bulk: b.bulk,
    sh: b.shoulder,
    hipY: 0.96 * H,
    spine: 0.1 * H,
    chest: 0.18 * H,
    neck: 0.24 * H,
    head: 0.1 * H,
    sx: 0.18 * H * (0.85 + 0.15 * b.shoulder),
    shY: 0.17 * H,
    ua: 0.29 * H,
    fa: 0.25 * H,
    hx: 0.095 * (0.9 + 0.1 * b.bulk),
    hipDrop: 0.04 * H,
    thigh: 0.44 * H,
    shin: 0.42 * H,
  };
}

/** Parent and bind-pose offset (relative to parent) for every bone. */
function offsets(d: Dims): Record<BoneName, [BoneName | null, number, number, number]> {
  return {
    root: [null, 0, 0, 0],
    hips: ['root', 0, d.hipY, 0],
    spine: ['hips', 0, d.spine, 0],
    chest: ['spine', 0, d.chest, 0],
    neck: ['chest', 0, d.neck, 0],
    head: ['neck', 0, d.head, 0],
    uaL: ['chest', -d.sx, d.shY, 0],
    faL: ['uaL', 0, -d.ua, 0],
    handL: ['faL', 0, -d.fa, 0],
    uaR: ['chest', d.sx, d.shY, 0],
    faR: ['uaR', 0, -d.ua, 0],
    handR: ['faR', 0, -d.fa, 0],
    thL: ['hips', -d.hx, -d.hipDrop, 0],
    shL: ['thL', 0, -d.thigh, 0],
    ftL: ['shL', 0, -d.shin, 0],
    thR: ['hips', d.hx, -d.hipDrop, 0],
    shR: ['thR', 0, -d.thigh, 0],
    ftR: ['shR', 0, -d.shin, 0],
  };
}

function bindPositions(d: Dims): Record<BoneName, THREE.Vector3> {
  const off = offsets(d);
  const out = {} as Record<BoneName, THREE.Vector3>;
  for (const n of BONES) {
    const [p, x, y, z] = off[n];
    out[n] = new THREE.Vector3(x, y, z).add(p ? out[p] : new THREE.Vector3());
  }
  return out;
}

interface Rig {
  bones: THREE.Bone[];
  b: Record<BoneName, THREE.Bone>;
}

function createRig(d: Dims): Rig {
  const off = offsets(d);
  const b = {} as Record<BoneName, THREE.Bone>;
  const bones: THREE.Bone[] = [];
  for (const n of BONES) {
    const bone = new THREE.Bone();
    bone.name = n;
    const [p, x, y, z] = off[n];
    bone.position.set(x, y, z);
    if (p) b[p].add(bone);
    b[n] = bone;
    bones.push(bone);
  }
  return { bones, b };
}

// ------------------------------------------------------------------ geometry helpers
const V = new THREE.Vector3();

function setSkin(g: THREE.BufferGeometry, fn: (p: THREE.Vector3) => [number, number, number]): THREE.BufferGeometry {
  const pos = g.attributes.position as THREE.BufferAttribute;
  const idx = new Uint16Array(pos.count * 4);
  const wt = new Float32Array(pos.count * 4);
  for (let i = 0; i < pos.count; i++) {
    V.fromBufferAttribute(pos, i);
    const [a, b, w] = fn(V);
    idx[i * 4] = a;
    idx[i * 4 + 1] = b;
    wt[i * 4] = w;
    wt[i * 4 + 1] = 1 - w;
  }
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(wt, 4));
  return g;
}

function rigid(g: THREE.BufferGeometry, bone: BoneName): THREE.BufferGeometry {
  const i = BI[bone];
  return setSkin(g, () => [i, i, 1]);
}

/** Smooth joint: 50/50 at the joint, fully child `len` past it along `dir`. */
function jointBlend(g: THREE.BufferGeometry, child: BoneName, parent: BoneName, joint: THREE.Vector3, dir: THREE.Vector3, len: number): THREE.BufferGeometry {
  const c = BI[child];
  const p = BI[parent];
  return setSkin(g, (v) => {
    const t = (v.x - joint.x) * dir.x + (v.y - joint.y) * dir.y + (v.z - joint.z) * dir.z;
    return [c, p, clamp01(0.5 + (0.5 * t) / len)];
  });
}

/**
 * Level of detail used while building: 'high' for the menu close-up,
 * 'low' in-game (far top-down camera) — about a third of the triangles.
 */
const DETAIL = { box: 2, radial: 1 };
export type CharacterLod = 'high' | 'low';

function rs(n: number, min: number): number {
  return Math.max(min, Math.round(n * DETAIL.radial));
}

function sph(r: number, w: number, h: number, phiStart?: number, phiLength?: number, thetaStart?: number, thetaLength?: number): THREE.SphereGeometry {
  return new THREE.SphereGeometry(r, rs(w, 6), rs(h, 4), phiStart, phiLength, thetaStart, thetaLength);
}

function tor(r: number, tube: number, radial: number, tubular: number, arc?: number): THREE.TorusGeometry {
  return new THREE.TorusGeometry(r, tube, rs(radial, 3), rs(tubular, 6), arc);
}

function cyl(rTop: number, rBottom: number, h: number, radial: number, hSeg = 1, open = false): THREE.CylinderGeometry {
  return new THREE.CylinderGeometry(rTop, rBottom, h, rs(radial, 5), hSeg, open);
}

function rbox(w: number, h: number, d: number, r: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, seg = 2): THREE.BufferGeometry {
  // Bevels are invisible from the in-game camera: plain boxes (12 triangles) at low LOD.
  const g =
    DETAIL.box === 0
      ? new THREE.BoxGeometry(w, h, d)
      : new RoundedBoxGeometry(w, h, d, Math.min(seg, DETAIL.box), Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3));
  if (rx || ry || rz) g.rotateX(rx).rotateY(ry).rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

/** Muscle-shaped limb hanging down from `top`. radii: [radius, t] with t 0 (top) → 1 (bottom). */
function limb(top: THREE.Vector3, length: number, radii: [number, number][], seg = 10, sx = 1, sz = 1): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const rev = [...radii].reverse();
  pts.push(new THREE.Vector2(0.001, -rev[0]![1] * length - 0.005));
  for (const [r, t] of rev) pts.push(new THREE.Vector2(r, -t * length));
  pts.push(new THREE.Vector2(0.001, -radii[0]![1] * length + 0.01));
  const g = new THREE.LatheGeometry(pts, rs(seg, 6));
  g.scale(sx, 1, sz);
  g.translate(top.x, top.y, top.z);
  return g;
}

function lathe(profile: [number, number][], seg: number, sx: number, sz: number, y0 = 0): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(r, y)),
    rs(seg, 6),
  );
  g.scale(sx, 1, sz);
  g.translate(0, y0, 0);
  return g;
}

// ------------------------------------------------------------------ operator builder
interface OperatorGeometry {
  slots: Record<MatSlot, THREE.BufferGeometry>;
  ghost: THREE.BufferGeometry;
  dims: Dims;
}

const geoCache = new Map<string, OperatorGeometry>();
const DOWN = new THREE.Vector3(0, -1, 0);
const UP = new THREE.Vector3(0, 1, 0);

function buildOperator(id: CharacterId, lod: CharacterLod): OperatorGeometry {
  const key = `${id}:${lod}`;
  const hit = geoCache.get(key);
  if (hit) return hit;
  DETAIL.box = lod === 'high' ? 2 : 0;
  DETAIL.radial = lod === 'high' ? 1 : 0.6;
  const d = dims(id);
  const p = bindPositions(d);
  const k = d.bulk;
  const H = d.H;
  const parts: Record<MatSlot, THREE.BufferGeometry[]> = { armor: [], suit: [], gear: [], accent: [], visor: [] };
  const add = (slot: MatSlot, g: THREE.BufferGeometry) => parts[slot].push(g);
  const heavy = id === 'titan';

  // ---- pelvis, belt, holster
  add('suit', rigid(lathe([[0.001, 0.8 * H], [0.12 * k, 0.81 * H], [0.15 * k, 0.87 * H], [0.148 * k, 0.97 * H], [0.001, 0.99 * H]], 14, 1, 0.74), 'hips'));
  add('gear', rigid(cyl(0.153 * k, 0.153 * k, 0.05, 18, 1, true).scale(1, 1, 0.76).translate(0, 0.945 * H, 0), 'hips'));
  add('gear', rigid(rbox(0.06, 0.045, 0.02, 0.008, 0, 0.945 * H, -0.118 * k), 'hips'));
  add('gear', rigid(rbox(0.07, 0.08, 0.05, 0.015, -0.12 * k, 0.93 * H, 0.08 * k, 0, 0.5, 0, 1), 'hips'));
  add('gear', rigid(rbox(0.07, 0.08, 0.05, 0.015, 0.12 * k, 0.93 * H, 0.08 * k, 0, -0.5, 0, 1), 'hips'));

  // ---- torso (under-suit) with blended spine / chest weights
  const torso = lathe(
    [
      [0.001, 0.92 * H],
      [0.135 * k, 0.93 * H],
      [0.128 * k, 1.04 * H],
      [0.142 * k, 1.15 * H],
      [0.17 * k, 1.28 * H],
      [0.176 * k, 1.36 * H],
      [0.152 * k, 1.44 * H],
      [0.075, 1.49 * H],
      [0.001, 1.5 * H],
    ],
    14,
    1,
    0.68,
  );
  const jLow = p.spine.y - 0.03;
  const jHigh = p.chest.y - 0.07;
  setSkin(torso, (v) => (v.y < (jLow + jHigh) / 2 ? [BI.spine, BI.hips, clamp01(0.5 + (v.y - jLow) / 0.08)] : [BI.chest, BI.spine, clamp01(0.5 + (v.y - jHigh) / 0.1)]));
  add('suit', torso);

  // ---- plate carrier, cummerbund, straps, pouches
  const plateW = (heavy ? 0.34 : 0.29) * k;
  const plateT = heavy ? 0.07 : 0.045;
  add('armor', rigid(rbox(plateW, 0.31 * H, plateT, 0.025, 0, 1.29 * H, -0.112 * k - plateT / 2, -0.07), 'chest'));
  add('armor', rigid(rbox(plateW, 0.33 * H, plateT, 0.025, 0, 1.29 * H, 0.112 * k + plateT / 2, 0.05), 'chest'));
  add('gear', rigid(rbox(0.34 * k, 0.11 * H, 0.245 * k, 0.03, 0, 1.13 * H, 0), 'spine'));
  for (const s of [-1, 1]) add('gear', rigid(rbox(0.055, 0.03, 0.26 * k, 0.012, s * 0.095 * k, 1.455 * H, 0, 0, 0, 0, 1), 'chest'));
  for (const x of [-0.085, 0, 0.085]) add('gear', rigid(rbox(0.07 * k, 0.085, 0.045, 0.012, x * k, 1.17 * H, -0.15 * k - plateT, -0.05, 0, 0, 1), 'chest'));
  add('gear', rigid(rbox(0.05, 0.11, 0.035, 0.01, -0.1 * k, 1.36 * H, -0.12 * k - plateT * 1.5, -0.07, 0, 0, 1), 'chest')); // radio
  add('accent', rigid(rbox(0.11 * k, 0.012, 0.006, 0.003, 0.03, 1.39 * H, -0.112 * k - plateT - 0.002, -0.07, 0, 0, 1), 'chest'));
  // Collar
  add('armor', rigid(tor(0.08, 0.02, 6, 18).rotateX(Math.PI / 2).scale(1.1, 1, 0.9).translate(0, 1.47 * H, 0.0), 'chest'));

  // ---- backpack / power cell
  add('gear', rigid(rbox(0.25 * k, 0.3 * H, 0.1, 0.03, 0, 1.27 * H, 0.112 * k + plateT + 0.05), 'chest'));
  add('armor', rigid(cyl(0.045, 0.045, 0.22 * H, 12).translate(0.07 * k, 1.27 * H, 0.112 * k + plateT + 0.11), 'chest'));
  add('accent', rigid(rbox(0.012, 0.18 * H, 0.012, 0.004, -0.06 * k, 1.27 * H, 0.112 * k + plateT + 0.102, 0, 0, 0, 1), 'chest'));
  add('accent', rigid(rbox(0.012, 0.18 * H, 0.012, 0.004, 0.0, 1.27 * H, 0.112 * k + plateT + 0.102, 0, 0, 0, 1), 'chest'));

  // ---- neck & head
  add('suit', jointBlend(cyl(0.052, 0.062, 0.13, 12).translate(0, p.neck.y + 0.04, 0), 'neck', 'chest', p.neck, UP, 0.04));
  const hc = new THREE.Vector3(0, p.head.y + 0.09 * H, 0.0);
  if (heavy) {
    // Heavy assault helmet: full shell, flared brim, armoured face plate with a visor slit.
    add('armor', rigid(sph(0.142, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.62).scale(1, 0.98, 1.08).translate(hc.x, hc.y + 0.01, hc.z), 'head'));
    add('armor', rigid(cyl(0.148, 0.155, 0.04, 20, 1, true).scale(1, 1, 1.08).translate(hc.x, hc.y - 0.035, hc.z), 'head'));
    add('suit', rigid(sph(0.11, 14, 10).scale(0.95, 1.05, 1.05).translate(hc.x, hc.y - 0.03, hc.z), 'head'));
    add('armor', rigid(rbox(0.19, 0.13, 0.05, 0.025, hc.x, hc.y - 0.035, hc.z - 0.12, 0.12), 'head'));
    add('visor', rigid(rbox(0.16, 0.035, 0.02, 0.008, hc.x, hc.y + 0.0, hc.z - 0.148, 0.12), 'head'));
  } else {
    add('armor', rigid(sph(0.128, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.64).scale(0.95, 1.02, 1.1).translate(hc.x, hc.y, hc.z), 'head'));
    add('suit', rigid(sph(0.105, 14, 10).scale(0.95, 1.05, 1.05).translate(hc.x, hc.y - 0.03, hc.z), 'head'));
    // Wrap-around visor (front band of a slightly larger sphere).
    add('visor', rigid(sph(0.132, 22, 8, Math.PI * 1.5 - 1.05, 2.1, Math.PI * 0.4, Math.PI * 0.2).scale(0.95, 1.02, 1.1).translate(hc.x, hc.y, hc.z), 'head'));
    add('armor', rigid(rbox(0.13, 0.07, 0.08, 0.025, hc.x, hc.y - 0.075, hc.z - 0.075), 'head')); // jaw guard
  }
  for (const s of [-1, 1]) {
    add('gear', rigid(cyl(0.032, 0.032, 0.03, 14).rotateZ(Math.PI / 2).translate(hc.x + s * (heavy ? 0.14 : 0.125), hc.y - 0.005, hc.z), 'head'));
    add('accent', rigid(tor(0.022, 0.004, 4, 14).rotateY(Math.PI / 2).translate(hc.x + s * (heavy ? 0.157 : 0.142), hc.y - 0.005, hc.z), 'head'));
  }

  // ---- arms
  for (const s of [-1, 1] as const) {
    const ua: BoneName = s < 0 ? 'uaL' : 'uaR';
    const fa: BoneName = s < 0 ? 'faL' : 'faR';
    const hand: BoneName = s < 0 ? 'handL' : 'handR';
    const sP = p[ua];
    const eP = p[fa];
    const wP = p[hand];
    add('suit', jointBlend(limb(sP, d.ua, [[0.062 * k, 0], [0.066 * k, 0.28], [0.058 * k, 0.6], [0.049 * k, 0.92], [0.046 * k, 1]], 10), ua, 'chest', sP, DOWN, 0.06));
    // Shoulder armour rides on the torso (like real shoulder protection), so it
    // never flares out when the arms come up to the weapon.
    const pr = (heavy ? 0.1 : 0.08) * d.sh;
    add('armor', rigid(sph(pr, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55).scale(1.05, 0.75, 1.15).rotateZ(-s * 0.35).translate(sP.x - s * 0.01, sP.y + 0.01, sP.z), 'chest'));
    add('gear', rigid(rbox(0.075, 0.07, 0.045, 0.018, eP.x, eP.y + 0.01, eP.z + 0.045, 0, 0, 0, 1), ua)); // elbow pad
    add('suit', jointBlend(limb(eP, d.fa, [[0.048 * k, 0], [0.052 * k, 0.22], [0.043 * k, 0.7], [0.035 * k, 1]], 10), fa, ua, eP, DOWN, 0.045));
    add('armor', rigid(rbox(0.078 * k, 0.15, 0.07 * k, 0.02, eP.x, eP.y - 0.13, eP.z - 0.006), fa)); // gauntlet
    add('accent', rigid(rbox(0.006, 0.09, 0.012, 0.003, eP.x + s * 0.04 * k, eP.y - 0.13, eP.z - 0.006, 0, 0, 0, 1), fa));
    add('gear', rigid(rbox(0.058, 0.1, 0.088, 0.022, wP.x, wP.y - 0.055, wP.z), hand)); // glove
    add('gear', rigid(rbox(0.025, 0.055, 0.025, 0.01, wP.x - s * 0.02, wP.y - 0.04, wP.z - 0.045, 0.4, 0, 0, 1), hand)); // thumb
    if (heavy && s < 0) {
      add('armor', rigid(rbox(0.05, 0.22, 0.12, 0.02, eP.x - 0.055, eP.y - 0.12, eP.z), fa)); // shield emitter
      add('accent', rigid(rbox(0.008, 0.18, 0.09, 0.003, eP.x - 0.082, eP.y - 0.12, eP.z, 0, 0, 0, 1), fa));
    }
  }

  // ---- legs
  for (const s of [-1, 1] as const) {
    const th: BoneName = s < 0 ? 'thL' : 'thR';
    const sh: BoneName = s < 0 ? 'shL' : 'shR';
    const ft: BoneName = s < 0 ? 'ftL' : 'ftR';
    const hP = p[th];
    const kP = p[sh];
    const aP = p[ft];
    add('suit', jointBlend(limb(hP, d.thigh, [[0.09 * k, 0], [0.092 * k, 0.15], [0.081 * k, 0.5], [0.062 * k, 0.9], [0.056 * k, 1]], 12, 1, 0.95), th, 'hips', hP, DOWN, 0.07));
    add('armor', rigid(rbox((heavy ? 0.12 : 0.1) * k, 0.2 * H, heavy ? 0.05 : 0.035, 0.015, hP.x, hP.y - 0.17 * H, hP.z - 0.077 * k, -0.06), th));
    if (s > 0) add('gear', rigid(rbox(0.05, 0.16, 0.1, 0.018, hP.x + 0.085 * k, hP.y - 0.14 * H, hP.z, 0, 0, 0.05), th)); // drop holster
    add('armor', rigid(rbox(0.1 * k, 0.11, 0.06, 0.025, kP.x, kP.y + 0.005, kP.z - 0.06), sh)); // knee pad
    add('suit', jointBlend(limb(kP, d.shin, [[0.057 * k, 0], [0.063 * k, 0.25], [0.05 * k, 0.65], [0.041 * k, 1]], 10), sh, th, kP, DOWN, 0.05));
    add('armor', rigid(rbox(0.075 * k, 0.21 * H, 0.032, 0.012, kP.x, kP.y - 0.2 * H, kP.z - 0.052), sh)); // shin guard
    // Boot: upper, cuff, sole.
    add('gear', rigid(rbox(0.105 * k, 0.095, 0.27, 0.035, aP.x, aP.y - 0.012, aP.z - 0.045), ft));
    add('gear', jointBlend(cyl(0.058 * k, 0.062 * k, 0.11, 12).translate(aP.x, aP.y + 0.05, aP.z), ft, sh, aP.clone().setY(aP.y + 0.09), DOWN, 0.03));
    add('gear', rigid(rbox(0.112 * k, 0.025, 0.285, 0.01, aP.x, aP.y - 0.058, aP.z - 0.045, 0, 0, 0, 1), ft));
  }

  // ---- agent-specific silhouette pieces
  if (id === 'bolt') {
    add('gear', rigid(cyl(0.005, 0.007, 0.22, 6).translate(0.085, hc.y + 0.16, hc.z + 0.05), 'head'));
    add('accent', rigid(sph(0.012, 8, 6).translate(0.085, hc.y + 0.27, hc.z + 0.05), 'head'));
    add('accent', rigid(rbox(0.004, 0.01, 0.16, 0.002, 0, hc.y + 0.115, hc.z + 0.01, 0, 0, 0, 1), 'head'));
  }
  if (id === 'pulse') {
    const z = 0.112 * k + plateT + 0.16;
    add('accent', rigid(tor(0.21, 0.016, 6, 36).translate(0, 1.33 * H, z), 'chest'));
    add('armor', rigid(cyl(0.03, 0.03, 0.05, 12).rotateX(Math.PI / 2).translate(0, 1.33 * H, z), 'chest'));
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      add('armor', rigid(sph(0.022, 8, 6).translate(Math.cos(a) * 0.21, 1.33 * H + Math.sin(a) * 0.21, z), 'chest'));
    }
  }

  const slots = {} as Record<MatSlot, THREE.BufferGeometry>;
  for (const s of SLOTS) slots[s] = merge(parts[s]);
  const ghost = merge([...parts.armor, ...parts.suit, ...parts.gear].map((g) => g.clone()));
  const out = { slots, ghost, dims: d };
  geoCache.set(key, out);
  return out;
}

/** Triangle count of one operator (all skinned slots) — used by the render budget test. */
export function operatorTriangles(id: CharacterId, lod: CharacterLod): number {
  const g = buildOperator(id, lod);
  let n = 0;
  for (const s of SLOTS) n += g.slots[s].attributes.position!.count / 3;
  return n;
}

// ------------------------------------------------------------------ look
/** Realistic tactical palettes: plates, nylon gear. */
const LOOK: Record<CharacterId, { plate: number; gear: number; suit: number; metal: number }> = {
  bolt: { plate: 0xc9ced4, gear: 0x24272b, suit: 0x2c3138, metal: 0.25 },
  titan: { plate: 0x56606b, gear: 0x3a3e2f, suit: 0x2a2e33, metal: 0.55 },
  pulse: { plate: 0x9b8c74, gear: 0x4f4232, suit: 0x33302d, metal: 0.2 },
};

// IK scratch.
const _d = new THREE.Vector3();
const _n = new THREE.Vector3();
const _e = new THREE.Vector3();
const _f = new THREE.Vector3();
const _t = new THREE.Vector3();
const _qU = new THREE.Quaternion();
const _qF = new THREE.Quaternion();
const _q = new THREE.Quaternion();
const _ax = new THREE.Vector3();

function solveArm(ua: THREE.Bone, fa: THREE.Bone, target: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3): void {
  _d.copy(target).sub(ua.position);
  let dist = _d.length();
  if (dist < 1e-4) return;
  _d.divideScalar(dist);
  dist = clamp(dist, Math.abs(l1 - l2) + 0.01, (l1 + l2) * 0.999);
  const cosA = clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1);
  _n.crossVectors(_d, pole);
  if (_n.lengthSq() < 1e-6) _n.set(1, 0, 0);
  _n.normalize();
  _e.copy(_d).applyAxisAngle(_n, Math.acos(cosA));
  _f.copy(ua.position).addScaledVector(_e, l1);
  _t.copy(ua.position).addScaledVector(_d, dist).sub(_f).normalize();
  _qU.setFromUnitVectors(DOWN, _e);
  _qF.setFromUnitVectors(DOWN, _t);
  ua.quaternion.copy(_qU);
  fa.quaternion.copy(_qU).invert().multiply(_qF);
}

// ------------------------------------------------------------------ view
export interface CharacterState {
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
}

interface Ghost {
  container: THREE.Group;
  rig: Rig;
  mat: THREE.MeshBasicMaterial;
  life: number;
}

export class CharacterView {
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly rig: Rig;
  private readonly d: Dims;
  private readonly weaponGroup = new THREE.Group();
  private weaponBody: THREE.Mesh | null = null;
  private weaponGlow: THREE.Mesh | null = null;
  private weaponId: WeaponId | null = null;
  private muzzleZ = -0.8;
  readonly armorMat: THREE.MeshStandardMaterial;
  readonly accentMat: THREE.MeshStandardMaterial;
  private readonly suitMat: THREE.MeshStandardMaterial;
  private readonly gearMat: THREE.MeshStandardMaterial;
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
  private readonly ghosts: Ghost[] = [];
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
  private flinchX = 0;
  private flinchZ = 0;
  private flinchVX = 0;
  private flinchVZ = 0;
  private spawnAnim = 1;
  private deathAnim = 0;
  private fallDirX = 0;
  private fallDirY = 1;
  private prevVx = 0;
  private prevVy = 0;
  private shieldPulse = 0;
  private crouch = 0;
  private readonly gripR = new THREE.Vector3();
  private readonly gripL = new THREE.Vector3();
  private readonly poleR = new THREE.Vector3(0.7, -1, 0.35).normalize();
  private readonly poleL = new THREE.Vector3(-0.8, -1, 0.1).normalize();

  constructor(character: CharacterId, isLocal: boolean, lod: CharacterLod = 'low') {
    this.character = character;
    const def = CHARACTERS[character];
    this.accent = def.accent;
    const geo = buildOperator(character, lod);
    this.d = geo.dims;
    const maps = operatorMaps();
    const look = LOOK[character];
    this.armorMat = new THREE.MeshStandardMaterial({ color: look.plate, roughness: 1, roughnessMap: maps.armorRough, normalMap: maps.armorNormal, normalScale: new THREE.Vector2(0.55, 0.55), metalness: look.metal, emissive: 0x000000 });
    this.suitMat = new THREE.MeshStandardMaterial({ color: look.suit, roughness: 0.88, metalness: 0.05, normalMap: maps.fabricNormal, normalScale: new THREE.Vector2(0.45, 0.45) });
    this.gearMat = new THREE.MeshStandardMaterial({ color: look.gear, roughness: 0.82, metalness: 0.08, normalMap: maps.fabricNormal, normalScale: new THREE.Vector2(0.35, 0.35) });
    this.accentMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: def.accent, emissiveIntensity: 2.2, roughness: 1 });
    this.visorMat = new THREE.MeshStandardMaterial({ color: 0x07090c, metalness: 0.9, roughness: 0.08, emissive: def.accent, emissiveIntensity: 0.35, envMapIntensity: 1.6 });
    this.weaponMat = new THREE.MeshStandardMaterial({ color: 0x2c3036, roughness: 0.42, metalness: 0.8, normalMap: maps.armorNormal, normalScale: new THREE.Vector2(0.3, 0.3) });
    this.weaponGlowMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: def.accent, emissiveIntensity: 2.4 });

    // Skeleton + 5 skinned meshes sharing it.
    this.rig = createRig(this.d);
    this.body.add(this.rig.b.root);
    this.body.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(this.rig.bones);
    const mats: Record<MatSlot, THREE.Material> = { armor: this.armorMat, suit: this.suitMat, gear: this.gearMat, accent: this.accentMat, visor: this.visorMat };
    for (const s of SLOTS) {
      const m = new THREE.SkinnedMesh(geo.slots[s], mats[s]);
      m.bind(skeleton, new THREE.Matrix4());
      m.frustumCulled = false;
      m.castShadow = s !== 'accent' && s !== 'visor';
      this.body.add(m);
    }
    this.rig.b.chest.add(this.weaponGroup);
    this.weaponGroup.position.set(0.06, 0.07, -0.17);
    this.body.scale.setScalar(SCALE);
    this.root.add(this.body);

    const tx = getTextures();
    // Ground indicator: blue for you, red for opponents (plus shape cue: you get a direction notch).
    this.ringMat = additive(tx.ring, isLocal ? PALETTE.blue : PALETTE.red, isLocal ? 0.9 : 0.7);
    this.ring = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7).rotateX(-Math.PI / 2), this.ringMat);
    this.ring.position.y = 0.03;
    this.root.add(this.ring);
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tx.scorch, transparent: true, opacity: 0.6, depthWrite: false }));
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

    // Dash afterimages: full-pose snapshots (own skeleton each).
    for (let i = 0; i < 4; i++) {
      const container = new THREE.Group();
      const rig = createRig(this.d);
      container.add(rig.b.root);
      container.updateMatrixWorld(true);
      const sk = new THREE.Skeleton(rig.bones);
      const mat = additive(null, def.accent, 0);
      const mesh = new THREE.SkinnedMesh(geo.ghost, mat);
      mesh.bind(sk, new THREE.Matrix4());
      mesh.frustumCulled = false;
      container.add(mesh);
      container.visible = false;
      container.scale.setScalar(SCALE);
      this.ghosts.push({ container, rig, mat, life: 0 });
    }
  }

  /** Ghost containers live in world space; the renderer adds them to the scene. */
  get ghostMeshes(): THREE.Object3D[] {
    return this.ghosts.map((g) => g.container);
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

  /** Hit flash + flinch away from the shot direction (sim dx, dy). */
  onHit(dx = 0, dy = 0): void {
    this.flash = 1;
    const l = Math.hypot(dx, dy);
    if (l < 1e-3) return;
    // World push direction → body-local (body faces legYaw).
    const yaw = this.legYaw - Math.PI / 2;
    const wx = dx / l;
    const wz = -dy / l;
    const lx = wx * Math.cos(yaw) - wz * Math.sin(yaw);
    const lz = wx * Math.sin(yaw) + wz * Math.cos(yaw);
    this.flinchVX += lz * 3.2;
    this.flinchVZ += -lx * 3.2;
    this.fallDirX = dx / l;
    this.fallDirY = dy / l;
  }

  onShieldBlock(): void {
    this.shieldPulse = 1;
  }

  onSpawn(): void {
    this.spawnAnim = 0;
    this.deathAnim = 0;
    this.body.position.set(0, 0, 0);
  }

  onDeath(): void {
    this.deathAnim = 0.001;
  }

  startGhosts(duration: number): void {
    this.ghostTimer = duration;
    this.nextGhost = 0;
  }

  update(dt: number, s: CharacterState, time: number, reduceFlashes: boolean): void {
    const root = this.root;
    const b = this.rig.b;
    root.position.set(s.x, 0, -s.y);

    if (!s.alive) {
      this.updateDeath(dt);
      this.updateGhosts(dt);
      return;
    }
    root.visible = !s.hidden;
    if (this.spawnAnim < 1) this.spawnAnim = Math.min(1, this.spawnAnim + dt * 4);
    const spawnK = 1 - Math.pow(1 - this.spawnAnim, 3);

    const speed = Math.hypot(s.vx, s.vy);
    const ratio = clamp(speed / 6, 0, 1.6);
    const moving = ratio > 0.06;

    // ---- yaw: hips toward movement, chest toward aim
    const moveAngle = Math.atan2(s.vy, s.vx);
    let legTarget = this.legYaw;
    let back = 1;
    if (speed > 0.4) {
      const dd = angleDiff(s.aim, moveAngle);
      if (Math.abs(dd) > Math.PI / 2) {
        legTarget = moveAngle + Math.PI;
        back = -1;
      } else legTarget = moveAngle;
      const twist = angleDiff(s.aim, legTarget);
      if (Math.abs(twist) > 1.2) legTarget = s.aim + Math.sign(twist) * 1.2;
    } else legTarget = s.aim;
    this.legYaw = dampAngle(this.legYaw, legTarget, 12, dt);
    this.aimYaw = dampAngle(this.aimYaw, s.aim, 26, dt);
    b.root.rotation.set(0, this.legYaw - Math.PI / 2, 0);
    const twist = clamp(angleDiff(this.legYaw, this.aimYaw), -1.25, 1.25);

    // ---- gait
    this.phase += ((speed * dt) / 2.3) * Math.PI * 2 * back;
    const amp = Math.min(1, ratio) * 0.62;
    this.crouch += ((s.dashing ? 1 : 0) - this.crouch) * Math.min(1, dt * 16);
    const cr = this.crouch;
    const legs: [THREE.Bone, THREE.Bone, THREE.Bone, number][] = [
      [b.thL, b.shL, b.ftL, 0],
      [b.thR, b.shR, b.ftR, Math.PI],
    ];
    for (const [th, sh, ft, off] of legs) {
      const ph = this.phase + off;
      const swing = Math.sin(ph) * amp;
      // Phase already runs backwards when backpedalling, so the swing leg is always cos(ph) > 0.
      const knee = (moving ? 0.12 + amp * 1.25 * Math.max(0, Math.cos(ph)) : 0.06) + cr * 0.9;
      th.rotation.set(swing + cr * 0.45, 0, 0);
      sh.rotation.set(-knee, 0, 0);
      ft.rotation.set(-(swing + cr * 0.45 - knee) * 0.85 + (moving ? Math.max(0, -Math.sin(ph)) * 0.25 * amp : 0), 0, 0);
    }
    const bob = moving ? Math.abs(Math.cos(this.phase)) * 0.045 * Math.min(1, ratio) : 0;
    const breathe = Math.sin(time * 2.1) * 0.006;
    b.hips.position.y = this.d.hipY - 0.03 * Math.min(1, ratio) - cr * 0.16 + bob + (moving ? 0 : breathe * 0.5);
    b.hips.rotation.set(0, moving ? Math.sin(this.phase) * 0.09 * Math.min(1, ratio) : 0, moving ? Math.sin(this.phase) * 0.045 * Math.min(1, ratio) : Math.sin(time * 0.7) * 0.015);

    // ---- spine / chest: twist toward aim, forward lean with speed, flinch spring, breathing
    this.flinchVX += (-this.flinchX * 140 - this.flinchVX * 14) * dt;
    this.flinchVZ += (-this.flinchZ * 140 - this.flinchVZ * 14) * dt;
    this.flinchX += this.flinchVX * dt;
    this.flinchZ += this.flinchVZ * dt;
    const forwardLean = -0.08 * Math.min(1, ratio) * back - cr * 0.35;
    b.spine.rotation.set(forwardLean * 0.6, twist * 0.4 - b.hips.rotation.y, 0);
    b.chest.rotation.set(forwardLean * 0.4 + this.flinchX + breathe, twist * 0.6, this.flinchZ);
    b.chest.scale.setScalar(1 + breathe * 0.4);
    b.neck.rotation.set(0.08, -twist * 0.15, 0);
    b.head.rotation.set(0.12 - forwardLean * 0.5, 0, -this.flinchZ * 0.5);

    // ---- weapon & arms (IK onto grip and foregrip)
    this.recoil = Math.max(0, this.recoil - dt * 8);
    const wg = this.weaponGroup;
    wg.position.set(0.06, 0.07 - cr * 0.1, -0.17 + this.recoil * 0.07);
    wg.rotation.set(this.recoil * 0.12 - cr * 0.3, 0, 0);
    wg.updateMatrix();
    this.gripR.set(0.0, -0.035, 0.05).applyMatrix4(wg.matrix);
    this.gripL.set(-0.02, -0.04, -0.27).applyMatrix4(wg.matrix);
    solveArm(b.uaR, b.faR, this.gripR, this.d.ua, this.d.fa, this.poleR);
    solveArm(b.uaL, b.faL, this.gripL, this.d.ua, this.d.fa, this.poleL);
    b.handR.rotation.set(-0.3, 0, 0);
    b.handL.rotation.set(-0.2, 0.3, 0);

    // ---- whole-body lean into acceleration (world space)
    const ax = (s.vx - this.prevVx) / Math.max(dt, 1e-3);
    const ay = (s.vy - this.prevVy) / Math.max(dt, 1e-3);
    this.prevVx = s.vx;
    this.prevVy = s.vy;
    const leanAmt = s.dashing ? 0.16 : 0.07;
    const fx = s.dashing ? s.vx / Math.max(speed, 1e-3) : clamp(ax / 60, -1, 1) + (s.vx / 6) * 0.5;
    const fy = s.dashing ? s.vy / Math.max(speed, 1e-3) : clamp(ay / 60, -1, 1) + (s.vy / 6) * 0.5;
    this.leanX += (-fy * leanAmt - this.leanX) * Math.min(1, dt * 12);
    this.leanZ += (-fx * leanAmt - this.leanZ) * Math.min(1, dt * 12);
    this.body.rotation.set(this.leanX, 0, this.leanZ);
    this.body.position.set(0, 0, 0);
    this.body.scale.setScalar(SCALE * spawnK);

    // ---- materials: hit flash, overdrive burn
    this.flash = Math.max(0, this.flash - dt * 10);
    const fl = reduceFlashes ? this.flash * 0.4 : this.flash;
    this.armorMat.emissive.setRGB(fl, fl * 0.95, fl * 0.9);
    const od = s.overdrive;
    this.accentMat.emissive.set(od ? PALETTE.orange : this.accent);
    this.accentMat.emissiveIntensity = od ? 4 + Math.sin(time * 18) * (reduceFlashes ? 0.3 : 1.2) : 2.2;
    this.visorMat.emissive.set(od ? PALETTE.orange : this.accent);
    this.visorMat.emissiveIntensity = od ? 1.4 : 0.35;
    this.weaponGlowMat.emissive.set(od ? PALETTE.orange : this.accent);
    this.weaponGlowMat.emissiveIntensity = 2.4 + s.charge * 6;

    // ---- threat aura, ring, shield, spawn bubble
    const lvl = s.threat;
    const auraOpacity = od ? 0.7 : [0, 0.18, 0.28, 0.4, 0.55, 0.75][lvl] ?? 0;
    this.auraMat.opacity = auraOpacity * (0.85 + 0.15 * Math.sin(time * 5));
    this.auraMat.color.set(lvl >= 4 ? 0xff5a1f : PALETTE.orange);
    this.aura.scale.setScalar(0.8 + lvl * 0.12 + (od ? 0.35 : 0));
    this.pillar.visible = lvl >= 5 || od;
    this.pillarMat.opacity = (lvl >= 5 ? 0.35 : 0) + (od ? 0.3 : 0);
    this.pillar.rotation.y = time;
    this.ring.rotation.y = this.aimYaw - Math.PI / 2;
    this.shield.visible = s.shield;
    if (s.shield) {
      this.shield.rotation.y = this.aimYaw - Math.PI / 2 + Math.PI;
      this.shieldPulse = Math.max(0, this.shieldPulse - dt * 6);
      this.shieldMat.opacity = 0.45 + this.shieldPulse * 0.5 + Math.sin(time * 20) * 0.05;
    }
    this.bubble.visible = s.invuln;
    if (s.invuln) {
      this.bubble.rotation.y = time * 1.5;
      this.bubbleMat.opacity = 0.22 + Math.sin(time * 9) * 0.06;
    }
    this.shadow.visible = true;

    // ---- afterimages
    if (this.ghostTimer > 0) {
      this.ghostTimer -= dt;
      this.nextGhost -= dt;
      if (this.nextGhost <= 0) {
        this.nextGhost = 0.035;
        this.spawnGhost(od);
      }
    }
    this.updateGhosts(dt);
  }

  private spawnGhost(od: boolean): void {
    const g = this.ghosts.find((x) => x.life <= 0);
    if (!g) return;
    this.body.updateMatrixWorld(true);
    for (let i = 0; i < this.rig.bones.length; i++) {
      g.rig.bones[i]!.position.copy(this.rig.bones[i]!.position);
      g.rig.bones[i]!.quaternion.copy(this.rig.bones[i]!.quaternion);
      g.rig.bones[i]!.scale.copy(this.rig.bones[i]!.scale);
    }
    g.container.position.copy(this.root.position);
    g.container.quaternion.copy(this.body.quaternion);
    g.container.visible = true;
    g.life = 1;
    g.mat.color.set(od ? PALETTE.orange : this.accent);
  }

  private updateGhosts(dt: number): void {
    for (const g of this.ghosts) {
      if (g.life <= 0) continue;
      g.life -= dt * 4;
      g.mat.opacity = Math.max(0, g.life) * 0.45;
      if (g.life <= 0) g.container.visible = false;
    }
  }

  /** Directional fall (pushed by the killing shot), knees buckle, then sink. */
  private updateDeath(dt: number): void {
    if (this.deathAnim <= 0 || this.deathAnim >= 1.6) {
      this.root.visible = false;
      return;
    }
    this.root.visible = true;
    this.deathAnim = Math.min(1.6, this.deathAnim + dt * 1.8);
    const k = Math.min(1, this.deathAnim);
    const e = 1 - Math.pow(1 - k, 3);
    const b = this.rig.b;
    // Fall axis: tip along the shot direction.
    _ax.set(-this.fallDirY, 0, -this.fallDirX).normalize();
    _q.setFromAxisAngle(_ax.lengthSq() > 0 ? _ax : _ax.set(1, 0, 0), e * 1.45);
    this.body.quaternion.copy(_q);
    b.thL.rotation.x = b.thR.rotation.x = e * 0.7;
    b.shL.rotation.x = b.shR.rotation.x = -e * 1.3;
    b.chest.rotation.x = e * 0.3;
    b.head.rotation.x = e * 0.5;
    b.hips.position.y = this.d.hipY - e * 0.25;
    for (const ua of [b.uaL, b.uaR]) ua.quaternion.slerp(_q.identity(), Math.min(1, dt * 6));
    // Sink through the floor after the impact.
    const sink = Math.max(0, this.deathAnim - 1) / 0.6;
    this.body.position.y = -sink * 1.2;
    this.ring.visible = false;
    this.aura.visible = false;
    this.pillar.visible = false;
    this.shield.visible = false;
    this.bubble.visible = false;
    this.shadow.visible = sink < 0.3;
    if (this.deathAnim >= 1.6) {
      this.root.visible = false;
      this.ring.visible = true;
      this.aura.visible = true;
    }
  }

  dispose(): void {
    for (const m of [this.armorMat, this.suitMat, this.gearMat, this.accentMat, this.visorMat, this.weaponMat, this.weaponGlowMat]) m.dispose();
  }
}
