/**
 * Procedural PBR maps for the operators (no external assets):
 *   - fabric:  twill-weave normal map for under-suits, straps and pouches
 *   - armour:  panel seams + scuffs normal map, and a roughness map with
 *              polished scratches and dull grime for plates and helmets
 * Height fields are drawn on a canvas, then converted to tangent-space
 * normals with a Sobel filter.
 */
import * as THREE from 'three';
import { Rng } from '../core/rng';

function heightCanvas(size: number, draw: (g: CanvasRenderingContext2D, rng: Rng) => void, seed: number): ImageData {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('2D canvas unavailable');
  g.fillStyle = 'rgb(128,128,128)';
  g.fillRect(0, 0, size, size);
  draw(g, new Rng(seed));
  return g.getImageData(0, 0, size, size);
}

function toNormalMap(h: ImageData, strength: number): THREE.DataTexture {
  const { width: w, height: hgt, data } = h;
  const out = new Uint8Array(w * hgt * 4);
  const at = (x: number, y: number) => data[(((y + hgt) % hgt) * w + ((x + w) % w)) * 4]! / 255;
  for (let y = 0; y < hgt; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1)) * strength;
      const dy = (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1)) * strength;
      const l = Math.hypot(dx, dy, 1);
      const i = (y * w + x) * 4;
      out[i] = Math.round(((-dx / l) * 0.5 + 0.5) * 255);
      out[i + 1] = Math.round(((dy / l) * 0.5 + 0.5) * 255);
      out[i + 2] = Math.round(((1 / l) * 0.5 + 0.5) * 255);
      out[i + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(out, w, hgt, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

function toGrayTexture(h: ImageData): THREE.DataTexture {
  const out = new Uint8Array(h.width * h.height * 4);
  for (let i = 0; i < h.width * h.height; i++) {
    const v = h.data[i * 4]!;
    // Roughness is read from the G channel by three.js.
    out[i * 4] = v;
    out[i * 4 + 1] = v;
    out[i * 4 + 2] = v;
    out[i * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(out, h.width, h.height, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

export interface OperatorMaps {
  fabricNormal: THREE.DataTexture;
  armorNormal: THREE.DataTexture;
  armorRough: THREE.DataTexture;
}

let cached: OperatorMaps | null = null;

export function operatorMaps(): OperatorMaps {
  if (cached) return cached;
  // Twill weave: diagonal ribs with per-thread jitter.
  const fabric = heightCanvas(
    128,
    (g, rng) => {
      for (let y = 0; y < 128; y++) {
        for (let x = 0; x < 128; x++) {
          const rib = Math.sin(((x + y) / 128) * Math.PI * 2 * 24) * 0.5 + 0.5;
          const cross = Math.sin((x / 128) * Math.PI * 2 * 48) * 0.15;
          const v = 90 + rib * 70 + cross * 60 + rng.range(-12, 12);
          g.fillStyle = `rgb(${v},${v},${v})`;
          g.fillRect(x, y, 1, 1);
        }
      }
    },
    11,
  );
  // Armour: large panel seams, rivets, scuffs.
  const armorH = heightCanvas(
    256,
    (g, rng) => {
      g.strokeStyle = 'rgb(40,40,40)';
      g.lineWidth = 3;
      for (const p of [64, 128, 192]) {
        g.beginPath();
        g.moveTo(p + rng.range(-6, 6), 0);
        g.lineTo(p + rng.range(-6, 6), 256);
        g.stroke();
      }
      g.beginPath();
      g.moveTo(0, 128);
      g.lineTo(256, 128);
      g.stroke();
      g.fillStyle = 'rgb(200,200,200)';
      for (let i = 0; i < 40; i++) {
        g.beginPath();
        g.arc(rng.range(0, 256), rng.range(0, 256), 1.6, 0, Math.PI * 2);
        g.fill();
      }
      g.strokeStyle = 'rgba(70,70,70,0.6)';
      g.lineWidth = 1;
      for (let i = 0; i < 120; i++) {
        const x = rng.range(0, 256);
        const y = rng.range(0, 256);
        const a = rng.range(0, Math.PI);
        const l = rng.range(3, 18);
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
        g.stroke();
      }
    },
    23,
  );
  // Roughness: satin base, polished scratches, dull grime patches.
  const rough = heightCanvas(
    256,
    (g, rng) => {
      g.fillStyle = 'rgb(118,118,118)';
      g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 26; i++) {
        const r = rng.range(15, 60);
        const x = rng.range(0, 256);
        const y = rng.range(0, 256);
        const gr = g.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, 'rgba(210,210,210,0.55)');
        gr.addColorStop(1, 'rgba(210,210,210,0)');
        g.fillStyle = gr;
        g.fillRect(x - r, y - r, r * 2, r * 2);
      }
      g.strokeStyle = 'rgba(40,40,40,0.8)';
      g.lineWidth = 1;
      for (let i = 0; i < 160; i++) {
        const x = rng.range(0, 256);
        const y = rng.range(0, 256);
        const a = rng.range(0, Math.PI);
        const l = rng.range(4, 26);
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
        g.stroke();
      }
    },
    37,
  );
  const fabricNormal = toNormalMap(fabric, 1.4);
  // Lathe UVs wrap a limb once: repeat so the weave stays fine-grained.
  fabricNormal.repeat.set(6, 4);
  cached = {
    fabricNormal,
    armorNormal: toNormalMap(armorH, 3.5),
    armorRough: toGrayTexture(rough),
  };
  return cached;
}
