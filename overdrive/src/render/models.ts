/**
 * Procedural weapon models (shared by operators and weapon pods), built from
 * bevelled primitives so edges catch light like machined parts.
 * Local space: forward = -Z, origin at the top of the pistol grip (where the
 * right hand's IK target sits); foregrip / handguard under z ≈ -0.27 (left hand).
 * Two merged geometries per weapon: body + emissive accents.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { WeaponId } from '../config/weapons';
import { merge } from './geometry';

function rb(w: number, h: number, d: number, r: number, x = 0, y = 0, z = 0, rx = 0): THREE.BufferGeometry {
  const g = new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3));
  if (rx) g.rotateX(rx);
  g.translate(x, y, z);
  return g;
}

function cyl(r: number, len: number, x = 0, y = 0, z = 0, seg = 12, r2 = r): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r2, r, len, seg);
  g.rotateX(Math.PI / 2); // along Z
  g.translate(x, y, z);
  return g;
}

function ring(r: number, tube: number, z: number, y = 0): THREE.BufferGeometry {
  const g = new THREE.TorusGeometry(r, tube, 6, 16);
  g.translate(0, y, z);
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
    // Bullpup-style assault rifle: receiver, handguard, optic, curved mag, stock.
    body = [
      rb(0.065, 0.1, 0.42, 0.015, 0, 0.03, -0.06), // receiver
      rb(0.06, 0.075, 0.26, 0.015, 0, 0.025, -0.36), // handguard
      cyl(0.017, 0.2, 0, 0.035, -0.58), // barrel
      cyl(0.026, 0.06, 0, 0.035, -0.69, 8), // muzzle brake
      rb(0.035, 0.11, 0.045, 0.012, 0, -0.06, 0.02, 0.28), // pistol grip
      rb(0.04, 0.15, 0.065, 0.01, 0, -0.07, -0.15, -0.22), // magazine
      rb(0.055, 0.09, 0.2, 0.02, 0, 0.0, 0.24), // stock
      rb(0.06, 0.11, 0.025, 0.01, 0, -0.0, 0.345), // butt pad
      rb(0.035, 0.045, 0.12, 0.01, 0, 0.1, -0.08), // optic body
      cyl(0.024, 0.04, 0, 0.1, -0.15, 12), // objective
      rb(0.03, 0.05, 0.035, 0.01, 0, -0.035, -0.3), // vertical foregrip
    ];
    glow = [cyl(0.018, 0.005, 0, 0.1, -0.172, 12), rb(0.004, 0.012, 0.2, 0.002, 0.034, 0.04, -0.1), rb(0.004, 0.01, 0.1, 0.002, 0.031, 0.03, -0.38)];
    muzzle = -0.72;
  } else if (id === 'shock') {
    // Energy scattergun: wide receiver, twin emitter tubes, pump grip, side cells.
    body = [
      rb(0.1, 0.11, 0.4, 0.025, 0, 0.03, -0.08), // receiver
      cyl(0.03, 0.34, -0.026, 0.045, -0.42), // emitter L
      cyl(0.03, 0.34, 0.026, 0.045, -0.42), // emitter R
      rb(0.11, 0.035, 0.06, 0.01, 0, 0.045, -0.6), // muzzle shroud
      rb(0.07, 0.05, 0.14, 0.015, 0, -0.025, -0.3), // pump
      rb(0.04, 0.12, 0.05, 0.012, 0, -0.06, 0.03, 0.25), // grip
      rb(0.07, 0.1, 0.18, 0.025, 0, 0.01, 0.2), // stock
    ];
    glow = [
      rb(0.012, 0.05, 0.12, 0.004, 0.056, 0.03, -0.1),
      rb(0.012, 0.05, 0.12, 0.004, -0.056, 0.03, -0.1),
      ring(0.03, 0.006, -0.59, 0.045).translate(-0.026, 0, 0),
      ring(0.03, 0.006, -0.59, 0.045).translate(0.026, 0, 0),
    ];
    muzzle = -0.66;
  } else {
    // Rail rifle: long barrel with induction coils, scope, skeleton stock.
    body = [
      rb(0.06, 0.1, 0.4, 0.015, 0, 0.03, -0.05), // receiver
      cyl(0.022, 0.62, 0, 0.04, -0.55), // barrel
      rb(0.05, 0.06, 0.2, 0.012, 0, 0.02, -0.33), // fore-end
      rb(0.035, 0.11, 0.045, 0.012, 0, -0.06, 0.03, 0.28), // grip
      rb(0.045, 0.06, 0.07, 0.01, 0, -0.04, -0.12), // power cell housing
      rb(0.04, 0.035, 0.24, 0.012, 0, 0.03, 0.26), // stock top bar
      rb(0.04, 0.035, 0.18, 0.012, 0, -0.04, 0.27), // stock bottom bar
      rb(0.05, 0.12, 0.03, 0.01, 0, -0.005, 0.38), // butt
      cyl(0.022, 0.2, 0, 0.11, -0.05, 12), // scope tube
      cyl(0.03, 0.04, 0, 0.11, -0.16, 12), // objective bell
    ];
    glow = [ring(0.034, 0.008, -0.38, 0.04), ring(0.034, 0.008, -0.5, 0.04), ring(0.034, 0.008, -0.62, 0.04), ring(0.034, 0.008, -0.74, 0.04), cyl(0.024, 0.005, 0, 0.11, -0.182, 12)];
    muzzle = -0.86;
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
