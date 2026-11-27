/**
 * Pooled CPU-simulated particles rendered as one GL_POINTS draw call per
 * blend mode. Fixed-size typed arrays: zero allocation during combat.
 * Capacity is set by the graphics profile.
 */
import * as THREE from 'three';

const VERT = `
attribute float aSize;
attribute float aAlpha;
attribute vec3 aColor;
varying float vAlpha;
varying vec3 vColor;
uniform float uScale;
void main() {
  vAlpha = aAlpha;
  vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = clamp(aSize * uScale / -mv.z, 1.0, 96.0);
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = `
varying float vAlpha;
varying vec3 vColor;
uniform float uSoft;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float d = length(p) * 2.0;
  float a = (1.0 - smoothstep(uSoft, 1.0, d)) * vAlpha;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vColor * a, a);
}`;

export interface EmitOptions {
  x: number;
  y: number;
  z: number;
  count: number;
  speed: number;
  speedJitter?: number;
  /** Direction bias (world). When omitted particles go in all directions. */
  dir?: THREE.Vector3;
  spread?: number;
  up?: number;
  life: number;
  lifeJitter?: number;
  size: number;
  sizeEnd?: number;
  color: THREE.Color | number;
  color2?: THREE.Color | number;
  gravity?: number;
  drag?: number;
  radius?: number;
}

export class ParticleSystem {
  readonly points: THREE.Points;
  private readonly cap: number;
  private n = 0;
  private readonly px: Float32Array;
  private readonly py: Float32Array;
  private readonly pz: Float32Array;
  private readonly vx: Float32Array;
  private readonly vy: Float32Array;
  private readonly vz: Float32Array;
  private readonly life: Float32Array;
  private readonly maxLife: Float32Array;
  private readonly s0: Float32Array;
  private readonly s1: Float32Array;
  private readonly grav: Float32Array;
  private readonly drag: Float32Array;
  private readonly col: Float32Array;
  private readonly pos: Float32Array;
  private readonly size: Float32Array;
  private readonly alpha: Float32Array;
  private readonly color: Float32Array;
  private readonly geo: THREE.BufferGeometry;
  private readonly mat: THREE.ShaderMaterial;
  private readonly tmpC = new THREE.Color();
  private readonly tmpC2 = new THREE.Color();
  enabled = true;

  constructor(capacity: number, additiveBlend: boolean, soft = 0.0) {
    this.cap = capacity;
    const f = () => new Float32Array(capacity);
    this.px = f();
    this.py = f();
    this.pz = f();
    this.vx = f();
    this.vy = f();
    this.vz = f();
    this.life = f();
    this.maxLife = f();
    this.s0 = f();
    this.s1 = f();
    this.grav = f();
    this.drag = f();
    this.col = new Float32Array(capacity * 3);
    this.pos = new Float32Array(capacity * 3);
    this.size = f();
    this.alpha = f();
    this.color = new Float32Array(capacity * 3);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aColor', new THREE.BufferAttribute(this.color, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { uScale: { value: 600 }, uSoft: { value: soft } },
      transparent: true,
      depthWrite: false,
      // Fragment output is premultiplied: additive = (One, One), smoke/debris = (One, 1 - srcAlpha).
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: additiveBlend ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
  }

  setScale(viewportHeight: number, fovDeg: number): void {
    this.mat.uniforms.uScale!.value = viewportHeight / (2 * Math.tan((fovDeg * Math.PI) / 360));
  }

  get count(): number {
    return this.n;
  }

  emit(o: EmitOptions, rnd: () => number = Math.random): void {
    if (!this.enabled) return;
    const c1 = this.tmpC.set(o.color as THREE.ColorRepresentation);
    const c2 = this.tmpC2.set((o.color2 ?? o.color) as THREE.ColorRepresentation);
    for (let k = 0; k < o.count; k++) {
      if (this.n >= this.cap) {
        // Recycle the oldest-ish slot rather than dropping important effects.
        this.kill(Math.floor(rnd() * this.cap));
      }
      const i = this.n++;
      const r = o.radius ?? 0;
      this.px[i] = o.x + (rnd() - 0.5) * r * 2;
      this.py[i] = o.y + (rnd() - 0.5) * r;
      this.pz[i] = o.z + (rnd() - 0.5) * r * 2;
      let dx: number;
      let dy: number;
      let dz: number;
      if (o.dir) {
        const sp = o.spread ?? 0.5;
        dx = o.dir.x + (rnd() - 0.5) * sp * 2;
        dy = o.dir.y + (rnd() - 0.5) * sp;
        dz = o.dir.z + (rnd() - 0.5) * sp * 2;
      } else {
        const a = rnd() * Math.PI * 2;
        const e = (rnd() - 0.3) * 1.4;
        dx = Math.cos(a);
        dy = e;
        dz = Math.sin(a);
      }
      const l = Math.hypot(dx, dy, dz) || 1;
      const sp = o.speed * (1 + (rnd() - 0.5) * 2 * (o.speedJitter ?? 0.4));
      this.vx[i] = (dx / l) * sp;
      this.vy[i] = (dy / l) * sp + (o.up ?? 0);
      this.vz[i] = (dz / l) * sp;
      const life = o.life * (1 + (rnd() - 0.5) * 2 * (o.lifeJitter ?? 0.3));
      this.life[i] = life;
      this.maxLife[i] = life;
      this.s0[i] = o.size;
      this.s1[i] = o.sizeEnd ?? o.size * 0.2;
      this.grav[i] = o.gravity ?? 0;
      this.drag[i] = o.drag ?? 2;
      const t = rnd();
      this.col[i * 3] = c1.r + (c2.r - c1.r) * t;
      this.col[i * 3 + 1] = c1.g + (c2.g - c1.g) * t;
      this.col[i * 3 + 2] = c1.b + (c2.b - c1.b) * t;
    }
  }

  private kill(i: number): void {
    const last = --this.n;
    if (i === last) return;
    this.px[i] = this.px[last]!;
    this.py[i] = this.py[last]!;
    this.pz[i] = this.pz[last]!;
    this.vx[i] = this.vx[last]!;
    this.vy[i] = this.vy[last]!;
    this.vz[i] = this.vz[last]!;
    this.life[i] = this.life[last]!;
    this.maxLife[i] = this.maxLife[last]!;
    this.s0[i] = this.s0[last]!;
    this.s1[i] = this.s1[last]!;
    this.grav[i] = this.grav[last]!;
    this.drag[i] = this.drag[last]!;
    this.col[i * 3] = this.col[last * 3]!;
    this.col[i * 3 + 1] = this.col[last * 3 + 1]!;
    this.col[i * 3 + 2] = this.col[last * 3 + 2]!;
  }

  update(dt: number): void {
    let i = 0;
    while (i < this.n) {
      this.life[i]! -= dt;
      if (this.life[i]! <= 0) {
        this.kill(i);
        continue;
      }
      const d = Math.exp(-this.drag[i]! * dt);
      this.vx[i]! *= d;
      this.vy[i] = this.vy[i]! * d - this.grav[i]! * dt;
      this.vz[i]! *= d;
      this.px[i]! += this.vx[i]! * dt;
      this.py[i]! += this.vy[i]! * dt;
      this.pz[i]! += this.vz[i]! * dt;
      if (this.py[i]! < 0.02 && this.grav[i]! > 0) {
        this.py[i] = 0.02;
        this.vy[i] = -this.vy[i]! * 0.35;
        this.vx[i]! *= 0.6;
        this.vz[i]! *= 0.6;
      }
      const k = this.life[i]! / this.maxLife[i]!;
      this.pos[i * 3] = this.px[i]!;
      this.pos[i * 3 + 1] = this.py[i]!;
      this.pos[i * 3 + 2] = this.pz[i]!;
      this.size[i] = this.s1[i]! + (this.s0[i]! - this.s1[i]!) * k;
      this.alpha[i] = Math.min(1, k * 1.6);
      this.color[i * 3] = this.col[i * 3]!;
      this.color[i * 3 + 1] = this.col[i * 3 + 1]!;
      this.color[i * 3 + 2] = this.col[i * 3 + 2]!;
      i++;
    }
    this.geo.setDrawRange(0, this.n);
    for (const name of ['position', 'aSize', 'aAlpha', 'aColor']) {
      const a = this.geo.attributes[name] as THREE.BufferAttribute;
      a.needsUpdate = true;
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * a.itemSize);
    }
  }

  clear(): void {
    this.n = 0;
    this.geo.setDrawRange(0, 0);
  }
}
