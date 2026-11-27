/**
 * Procedural textures generated once at startup on a 2D canvas.
 * No external image assets: zero licensing risk, tiny download, and every
 * surface shares the same art direction (docs/ART_DIRECTION.md).
 */
import * as THREE from 'three';
import { Rng } from '../core/rng';

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) throw new Error('2D canvas unavailable');
  return [c, g];
}

function toTexture(c: HTMLCanvasElement, repeat = 1, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

function noise(g: CanvasRenderingContext2D, w: number, h: number, rng: Rng, amount: number, alpha: number, size = 1): void {
  for (let i = 0; i < amount; i++) {
    const v = Math.floor(rng.range(0, 255));
    g.fillStyle = `rgba(${v},${v},${v},${alpha * rng.next()})`;
    g.fillRect(rng.range(0, w), rng.range(0, h), size, size);
  }
}

export interface TextureSet {
  floor: THREE.CanvasTexture;
  metal: THREE.CanvasTexture;
  container: THREE.CanvasTexture;
  hazardStripe: THREE.CanvasTexture;
  grate: THREE.CanvasTexture;
  glow: THREE.CanvasTexture;
  ring: THREE.CanvasTexture;
  beam: THREE.CanvasTexture;
  streak: THREE.CanvasTexture;
  scorch: THREE.CanvasTexture;
  star: THREE.CanvasTexture;
}

let cached: TextureSet | null = null;

export function getTextures(): TextureSet {
  if (cached) return cached;
  const rng = new Rng(77);

  // ---- concrete floor: 4 m panels with seams, stains and aggregate.
  const [fc, fg] = canvas(512, 512);
  fg.fillStyle = '#2a2f37';
  fg.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 40; i++) {
    const r = rng.range(30, 140);
    const x = rng.range(0, 512);
    const y = rng.range(0, 512);
    const grad = fg.createRadialGradient(x, y, 0, x, y, r);
    const dark = rng.chance(0.6);
    grad.addColorStop(0, dark ? 'rgba(10,12,16,0.22)' : 'rgba(90,96,106,0.12)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    fg.fillStyle = grad;
    fg.fillRect(x - r, y - r, r * 2, r * 2);
  }
  noise(fg, 512, 512, rng, 26000, 0.12);
  fg.strokeStyle = 'rgba(8,10,13,0.85)';
  fg.lineWidth = 3;
  fg.strokeRect(1.5, 1.5, 509, 509);
  fg.strokeStyle = 'rgba(120,128,140,0.18)';
  fg.lineWidth = 1;
  fg.strokeRect(4.5, 4.5, 503, 503);
  // bolt holes in panel corners
  fg.fillStyle = 'rgba(8,10,13,0.7)';
  for (const [x, y] of [
    [14, 14],
    [498, 14],
    [14, 498],
    [498, 498],
  ] as const) {
    fg.beginPath();
    fg.arc(x, y, 4, 0, Math.PI * 2);
    fg.fill();
  }
  const floor = toTexture(fc);

  // ---- brushed metal panels
  const [mc, mg] = canvas(256, 256);
  mg.fillStyle = '#3a434e';
  mg.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y++) {
    mg.fillStyle = `rgba(255,255,255,${0.015 + rng.next() * 0.03})`;
    mg.fillRect(0, y, 256, 1);
  }
  mg.strokeStyle = 'rgba(10,12,15,0.9)';
  mg.lineWidth = 3;
  mg.strokeRect(0, 0, 256, 128);
  mg.strokeRect(0, 128, 256, 128);
  mg.strokeStyle = 'rgba(200,210,220,0.12)';
  mg.lineWidth = 1;
  mg.strokeRect(3, 3, 250, 122);
  mg.strokeRect(3, 131, 250, 122);
  noise(mg, 256, 256, rng, 4000, 0.15);
  const metal = toTexture(mc);

  // ---- corrugated container side (grayscale; tinted by material colour)
  const [cc, cg] = canvas(256, 128);
  cg.fillStyle = '#bfc4ca';
  cg.fillRect(0, 0, 256, 128);
  for (let x = 0; x < 256; x += 16) {
    const grad = cg.createLinearGradient(x, 0, x + 16, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0.32)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.18)');
    grad.addColorStop(1, 'rgba(0,0,0,0.32)');
    cg.fillStyle = grad;
    cg.fillRect(x, 0, 16, 128);
  }
  cg.fillStyle = 'rgba(0,0,0,0.35)';
  cg.fillRect(0, 0, 256, 6);
  cg.fillRect(0, 122, 256, 6);
  for (let i = 0; i < 18; i++) {
    cg.fillStyle = `rgba(90,40,20,${rng.range(0.05, 0.2)})`;
    cg.fillRect(rng.range(0, 256), rng.range(0, 128), rng.range(4, 30), rng.range(2, 40));
  }
  noise(cg, 256, 128, rng, 3000, 0.12);
  const container = toTexture(cc);

  // ---- yellow / black hazard stripes
  const [hc, hg] = canvas(128, 32);
  hg.fillStyle = '#e8b012';
  hg.fillRect(0, 0, 128, 32);
  hg.fillStyle = '#16181c';
  for (let x = -32; x < 160; x += 32) {
    hg.beginPath();
    hg.moveTo(x, 32);
    hg.lineTo(x + 16, 32);
    hg.lineTo(x + 32, 0);
    hg.lineTo(x + 16, 0);
    hg.closePath();
    hg.fill();
  }
  noise(hg, 128, 32, rng, 800, 0.25);
  const hazardStripe = toTexture(hc);

  // ---- floor grate (for hazards / catwalks)
  const [gc, gg] = canvas(128, 128);
  gg.fillStyle = '#0c0e11';
  gg.fillRect(0, 0, 128, 128);
  gg.fillStyle = '#4b5561';
  for (let i = 0; i < 128; i += 16) {
    gg.fillRect(i, 0, 4, 128);
    gg.fillRect(0, i, 128, 4);
  }
  const grate = toTexture(gc);

  // ---- soft radial glow (white, tinted per use)
  const [oc, og] = canvas(128, 128);
  const rg = og.createRadialGradient(64, 64, 0, 64, 64, 64);
  rg.addColorStop(0, 'rgba(255,255,255,1)');
  rg.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  rg.addColorStop(0.6, 'rgba(255,255,255,0.12)');
  rg.addColorStop(1, 'rgba(255,255,255,0)');
  og.fillStyle = rg;
  og.fillRect(0, 0, 128, 128);
  const glow = toTexture(oc, 1);
  glow.wrapS = glow.wrapT = THREE.ClampToEdgeWrapping;

  // ---- ring
  const [rc, rgx] = canvas(256, 256);
  const rr = rgx.createRadialGradient(128, 128, 90, 128, 128, 128);
  rr.addColorStop(0, 'rgba(255,255,255,0)');
  rr.addColorStop(0.55, 'rgba(255,255,255,1)');
  rr.addColorStop(0.75, 'rgba(255,255,255,0.35)');
  rr.addColorStop(1, 'rgba(255,255,255,0)');
  rgx.fillStyle = rr;
  rgx.fillRect(0, 0, 256, 256);
  const ring = toTexture(rc, 1);
  ring.wrapS = ring.wrapT = THREE.ClampToEdgeWrapping;

  // ---- vertical beam gradient (bottom bright → top transparent)
  const [bc, bg] = canvas(32, 256);
  const bgr = bg.createLinearGradient(0, 256, 0, 0);
  bgr.addColorStop(0, 'rgba(255,255,255,0.9)');
  bgr.addColorStop(0.3, 'rgba(255,255,255,0.35)');
  bgr.addColorStop(1, 'rgba(255,255,255,0)');
  bg.fillStyle = bgr;
  bg.fillRect(0, 0, 32, 256);
  const hgr = bg.createLinearGradient(0, 0, 32, 0);
  hgr.addColorStop(0, 'rgba(0,0,0,0.9)');
  hgr.addColorStop(0.5, 'rgba(0,0,0,0)');
  hgr.addColorStop(1, 'rgba(0,0,0,0.9)');
  bg.globalCompositeOperation = 'destination-out';
  bg.fillStyle = hgr;
  bg.fillRect(0, 0, 32, 256);
  const beam = toTexture(bc, 1);
  beam.wrapS = beam.wrapT = THREE.ClampToEdgeWrapping;

  // ---- streak (tracer): bright head fading to tail along U, soft across V
  const [sc, sg] = canvas(128, 16);
  const sgr = sg.createLinearGradient(0, 0, 128, 0);
  sgr.addColorStop(0, 'rgba(255,255,255,0)');
  sgr.addColorStop(0.75, 'rgba(255,255,255,0.7)');
  sgr.addColorStop(1, 'rgba(255,255,255,1)');
  sg.fillStyle = sgr;
  sg.fillRect(0, 0, 128, 16);
  const vgr = sg.createLinearGradient(0, 0, 0, 16);
  vgr.addColorStop(0, 'rgba(0,0,0,1)');
  vgr.addColorStop(0.5, 'rgba(0,0,0,0)');
  vgr.addColorStop(1, 'rgba(0,0,0,1)');
  sg.globalCompositeOperation = 'destination-out';
  sg.fillStyle = vgr;
  sg.fillRect(0, 0, 128, 16);
  const streak = toTexture(sc, 1);
  streak.wrapS = streak.wrapT = THREE.ClampToEdgeWrapping;

  // ---- scorch mark
  const [zc, zg] = canvas(128, 128);
  const zgr = zg.createRadialGradient(64, 64, 4, 64, 64, 64);
  zgr.addColorStop(0, 'rgba(0,0,0,0.85)');
  zgr.addColorStop(0.5, 'rgba(10,8,6,0.5)');
  zgr.addColorStop(1, 'rgba(0,0,0,0)');
  zg.fillStyle = zgr;
  zg.fillRect(0, 0, 128, 128);
  const scorch = toTexture(zc, 1);
  scorch.wrapS = scorch.wrapT = THREE.ClampToEdgeWrapping;

  // ---- 4-point star (muzzle flash / impact)
  const [stc, stg] = canvas(128, 128);
  stg.translate(64, 64);
  for (let k = 0; k < 2; k++) {
    stg.save();
    stg.rotate((k * Math.PI) / 2);
    const g2 = stg.createLinearGradient(-64, 0, 64, 0);
    g2.addColorStop(0, 'rgba(255,255,255,0)');
    g2.addColorStop(0.5, 'rgba(255,255,255,1)');
    g2.addColorStop(1, 'rgba(255,255,255,0)');
    stg.fillStyle = g2;
    stg.beginPath();
    stg.moveTo(-64, 0);
    stg.lineTo(0, -7);
    stg.lineTo(64, 0);
    stg.lineTo(0, 7);
    stg.closePath();
    stg.fill();
    stg.restore();
  }
  const sr = stg.createRadialGradient(0, 0, 0, 0, 0, 30);
  sr.addColorStop(0, 'rgba(255,255,255,1)');
  sr.addColorStop(1, 'rgba(255,255,255,0)');
  stg.fillStyle = sr;
  stg.fillRect(-30, -30, 60, 60);
  const star = toTexture(stc, 1);
  star.wrapS = star.wrapT = THREE.ClampToEdgeWrapping;

  cached = { floor, metal, container, hazardStripe, grate, glow, ring, beam, streak, scorch, star };
  return cached;
}

/** Text decal (zone names painted on the floor). */
export function textTexture(text: string, color = 'rgba(237,242,247,0.16)', w = 512, h = 128): THREE.CanvasTexture {
  const [c, g] = canvas(w, h);
  g.clearRect(0, 0, w, h);
  g.font = `700 ${Math.floor(h * 0.62)}px "Chakra Petch", "Arial Narrow", sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = color;
  g.fillText(text, w / 2, h / 2 + 4);
  const t = toTexture(c, 1);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}
