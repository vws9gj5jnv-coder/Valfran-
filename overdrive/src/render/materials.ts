import * as THREE from 'three';
import { getTextures } from './textures';

/** Brand palette (docs/ART_DIRECTION.md). */
export const PALETTE = {
  carbon: 0x101216,
  anthracite: 0x20252d,
  metal: 0x46515d,
  white: 0xedf2f7,
  orange: 0xff7900,
  blue: 0x35b8ff,
  red: 0xff4048,
  yellow: 0xe8b012,
};

/**
 * Shared "see-through" cutout: fragments of tall geometry that sit between the
 * camera and the local player are dithered away in a soft circle, so the
 * player is never hidden behind a container (brief §18).
 */
export const cutout = {
  uCut: { value: new THREE.Vector3(-9999, -9999, 0) },
  uCutRadius: { value: 0 },
};

export function withCutout<T extends THREE.Material>(mat: T): T {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uCut = cutout.uCut;
    shader.uniforms.uCutRadius = cutout.uCutRadius;
    shader.fragmentShader = shader.fragmentShader.replace(
      'void main() {',
      `uniform vec3 uCut;
uniform float uCutRadius;
float odBayer(vec2 p) {
  vec2 q = mod(floor(p), 4.0);
  float i = q.x + q.y * 4.0;
  // 4x4 ordered dither, unrolled for GLSL ES 1.0 compatibility
  float b = 0.0;
  if (i < 1.0) b = 0.0; else if (i < 2.0) b = 8.0; else if (i < 3.0) b = 2.0; else if (i < 4.0) b = 10.0;
  else if (i < 5.0) b = 12.0; else if (i < 6.0) b = 4.0; else if (i < 7.0) b = 14.0; else if (i < 8.0) b = 6.0;
  else if (i < 9.0) b = 3.0; else if (i < 10.0) b = 11.0; else if (i < 11.0) b = 1.0; else if (i < 12.0) b = 9.0;
  else if (i < 13.0) b = 15.0; else if (i < 14.0) b = 7.0; else if (i < 15.0) b = 13.0; else b = 5.0;
  return (b + 0.5) / 16.0;
}
void main() {
  if (uCutRadius > 0.0 && gl_FragCoord.z < uCut.z) {
    float d = distance(gl_FragCoord.xy, uCut.xy);
    float k = 1.0 - smoothstep(uCutRadius * 0.55, uCutRadius, d);
    if (k * 0.85 > odBayer(gl_FragCoord.xy)) discard;
  }
`,
    );
  };
  // Distinct program cache key so cutout and non-cutout variants never collide.
  mat.customProgramCacheKey = () => 'od-cutout';
  return mat;
}

export interface MaterialSet {
  floor: THREE.MeshStandardMaterial;
  perimeter: THREE.MeshStandardMaterial;
  hallWall: THREE.MeshStandardMaterial;
  container: THREE.MeshStandardMaterial[];
  machine: THREE.MeshStandardMaterial;
  cover: THREE.MeshStandardMaterial;
  stripe: THREE.MeshStandardMaterial;
  concrete: THREE.MeshStandardMaterial;
  darkMetal: THREE.MeshStandardMaterial;
  emissiveOrange: THREE.MeshStandardMaterial;
  emissiveBlue: THREE.MeshStandardMaterial;
  emissiveRed: THREE.MeshStandardMaterial;
  emissiveWhite: THREE.MeshStandardMaterial;
  crate: THREE.MeshStandardMaterial;
  barrel: THREE.MeshStandardMaterial;
  grate: THREE.MeshStandardMaterial;
  reactorCore: THREE.MeshStandardMaterial;
}

let mats: MaterialSet | null = null;

export function getMaterials(): MaterialSet {
  if (mats) return mats;
  const tx = getTextures();
  const floorTex = tx.floor.clone();
  floorTex.repeat.set(16, 11);
  floorTex.needsUpdate = true;
  const metalTex = tx.metal.clone();
  metalTex.needsUpdate = true;

  const std = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(p);
  const emissive = (c: number, i = 2.2) => std({ color: 0x000000, emissive: c, emissiveIntensity: i, roughness: 1, metalness: 0 });

  const containerColors = [0x3f5b61, 0x7b4126, 0x4c5866];
  mats = {
    floor: std({ map: floorTex, color: 0xffffff, roughness: 0.92, metalness: 0.05 }),
    perimeter: withCutout(std({ map: metalTex, color: 0x5a6470, roughness: 0.55, metalness: 0.65 })),
    hallWall: withCutout(std({ map: metalTex, color: 0x6d7682, roughness: 0.6, metalness: 0.5 })),
    container: containerColors.map((c) => withCutout(std({ map: tx.container, color: c, roughness: 0.55, metalness: 0.55 }))),
    machine: withCutout(std({ map: metalTex, color: 0x59636f, roughness: 0.45, metalness: 0.75 })),
    cover: std({ color: 0x59616c, roughness: 0.75, metalness: 0.3 }),
    stripe: std({ map: tx.hazardStripe, color: 0xffffff, roughness: 0.6, metalness: 0.2 }),
    concrete: withCutout(std({ color: 0x6b7079, roughness: 0.9, metalness: 0.05 })),
    darkMetal: withCutout(std({ color: 0x2a3039, roughness: 0.4, metalness: 0.85 })),
    emissiveOrange: emissive(PALETTE.orange, 2.4),
    emissiveBlue: emissive(PALETTE.blue, 2.0),
    emissiveRed: emissive(PALETTE.red, 2.2),
    emissiveWhite: emissive(0xffffff, 1.6),
    crate: std({ map: metalTex, color: 0x8a6a46, roughness: 0.6, metalness: 0.4 }),
    barrel: std({ color: 0xb8282e, roughness: 0.45, metalness: 0.5 }),
    grate: std({ map: tx.grate, color: 0xffffff, roughness: 0.5, metalness: 0.7 }),
    reactorCore: std({ color: 0x1a0d04, emissive: PALETTE.orange, emissiveIntensity: 3, roughness: 0.3, metalness: 0 }),
  };
  return mats;
}

/** Additive unlit material for glows, beams and effects. */
export function additive(map: THREE.Texture | null, color: number, opacity = 1): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    map,
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
}
