/**
 * Procedural models: weapons (shared by characters and weapon pods).
 * Built from primitives and merged so each weapon is 2 draw calls
 * (body + emissive accents).
 */
import * as THREE from 'three';
import type { WeaponId } from '../config/weapons';
import { merge } from './geometry';

function b(w: number, h: number, d: number, x = 0, y = 0, z = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
}

function cyl(r: number, len: number, x = 0, y = 0, z = 0, seg = 10): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, r, len, seg);
  g.rotateX(Math.PI / 2); // along +Z (forward)
  g.translate(x, y, z);
  return g;
}

const cache = new Map<WeaponId, { body: THREE.BufferGeometry; glow: THREE.BufferGeometry; muzzle: number }>();

/** Weapon geometry in local space: forward = -Z, origin at the grip. */
export function weaponGeometry(id: WeaponId) {
  const hit = cache.get(id);
  if (hit) return hit;
  let body: THREE.BufferGeometry[];
  let glow: THREE.BufferGeometry[];
  let muzzle: number;
  if (id === 'vortex') {
    body = [b(0.12, 0.16, 0.62, 0, 0.02, -0.18), b(0.08, 0.18, 0.1, 0, -0.1, -0.05), b(0.07, 0.1, 0.22, 0, 0.0, 0.18), cyl(0.035, 0.32, 0, 0.03, -0.62)];
    glow = [b(0.13, 0.03, 0.34, 0, 0.11, -0.2), b(0.02, 0.05, 0.05, 0.065, 0.03, -0.45)];
    muzzle = -0.8;
  } else if (id === 'shock') {
    body = [b(0.2, 0.18, 0.5, 0, 0.02, -0.12), cyl(0.05, 0.34, -0.05, 0.04, -0.5), cyl(0.05, 0.34, 0.05, 0.04, -0.5), b(0.09, 0.2, 0.1, 0, -0.1, 0.0), b(0.16, 0.12, 0.2, 0, 0.0, 0.2)];
    glow = [b(0.22, 0.04, 0.12, 0, 0.12, -0.25), b(0.2, 0.02, 0.02, 0, 0.04, -0.68)];
    muzzle = -0.7;
  } else {
    body = [b(0.1, 0.14, 0.5, 0, 0.02, -0.05), cyl(0.03, 0.75, 0, 0.04, -0.62), b(0.08, 0.16, 0.1, 0, -0.1, 0.05), b(0.06, 0.08, 0.26, 0, 0.0, 0.3)];
    glow = [cyl(0.055, 0.05, 0, 0.04, -0.4), cyl(0.055, 0.05, 0, 0.04, -0.6), cyl(0.055, 0.05, 0, 0.04, -0.8), b(0.03, 0.03, 0.2, 0, 0.1, -0.1)];
    muzzle = -1.0;
  }
  const out = { body: merge(body), glow: merge(glow), muzzle };
  cache.set(id, out);
  return out;
}

export const WEAPON_COLORS: Record<WeaponId, number> = {
  vortex: 0xff7900,
  shock: 0x35b8ff,
  rail: 0xedf2f7,
};
