import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Sim (x, y) → world (x, 0, -y). North (+y) is away from the camera. */
export function toWorld(x: number, y: number, h = 0, out = new THREE.Vector3()): THREE.Vector3 {
  return out.set(x, h, -y);
}

/** Box positioned by sim-space AABB and vertical range. */
export function boxGeom(minX: number, minY: number, maxX: number, maxY: number, y0: number, y1: number): THREE.BufferGeometry {
  const w = maxX - minX;
  const d = maxY - minY;
  const h = y1 - y0;
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate((minX + maxX) / 2, y0 + h / 2, -(minY + maxY) / 2);
  return g;
}

export function scaleUV(g: THREE.BufferGeometry, su: number, sv: number): THREE.BufferGeometry {
  const uv = g.attributes.uv as THREE.BufferAttribute | undefined;
  if (!uv) return g;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  uv.needsUpdate = true;
  return g;
}

/** World-scale UVs for a box so tiled textures keep a constant texel density. */
export function boxGeomTiled(minX: number, minY: number, maxX: number, maxY: number, y0: number, y1: number, tile = 2): THREE.BufferGeometry {
  const g = boxGeom(minX, minY, maxX, maxY, y0, y1);
  const w = maxX - minX;
  const d = maxY - minY;
  const h = y1 - y0;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  // BoxGeometry face order: +x, -x, +y, -y, +z, -z (4 verts each)
  const dims: [number, number][] = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ];
  for (let f = 0; f < 6; f++) {
    const [su, sv] = dims[f]!;
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      uv.setXY(i, (uv.getX(i) * su) / tile, (uv.getY(i) * sv) / tile);
    }
  }
  uv.needsUpdate = true;
  return g;
}

export function merge(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  if (list.length === 0) return new THREE.BufferGeometry();
  // Normalise attribute sets (some primitives lack uv) before merging.
  for (const g of list) {
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position!.count * 2), 2));
  }
  const nonIndexed = list.map((g) => (g.index ? g.toNonIndexed() : g));
  const m = mergeGeometries(nonIndexed, false);
  if (!m) throw new Error('mergeGeometries failed');
  return m;
}

export function cylinderAt(x: number, y: number, r: number, y0: number, y1: number, seg = 20, rTop = r): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rTop, r, y1 - y0, seg);
  g.translate(x, y0 + (y1 - y0) / 2, -y);
  return g;
}

/** Flat ring on the ground (XZ plane). */
export function ringFlat(inner: number, outer: number, seg = 48, thetaStart = 0, thetaLength = Math.PI * 2): THREE.BufferGeometry {
  const g = new THREE.RingGeometry(inner, outer, seg, 1, thetaStart, thetaLength);
  g.rotateX(-Math.PI / 2);
  return g;
}

/** Flat plane on the ground (XZ plane), centered. */
export function planeFlat(w: number, d: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, d);
  g.rotateX(-Math.PI / 2);
  return g;
}
