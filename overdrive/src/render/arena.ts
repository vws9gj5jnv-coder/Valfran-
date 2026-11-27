/**
 * Arena view: static level geometry (merged per material to keep draw calls
 * low) plus the dynamic world objects (doors, crates, barrels, hazards,
 * extraction pads, pickups, weapon pods).
 */
import * as THREE from 'three';
import type { MapDef, WallDef } from '../config/maps/types';
import type { World } from '../sim/world';
import { additive, getMaterials, PALETTE, withCutout } from './materials';
import { boxGeom, boxGeomTiled, cylinderAt, merge, planeFlat, ringFlat, scaleUV, toWorld } from './geometry';
import { getTextures, textTexture } from './textures';
import { weaponGeometry, WEAPON_COLORS } from './models';

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpS = new THREE.Vector3();
const tmpP = new THREE.Vector3();
const tmpC = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

interface DoorView {
  a: THREE.Mesh;
  b: THREE.Mesh | null;
  light: THREE.Mesh;
  horizontal: boolean;
  shutter: boolean;
  shown: number;
}

interface PadView {
  group: THREE.Group;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  beam: THREE.Mesh;
  beamMat: THREE.MeshBasicMaterial;
  progress: THREE.Mesh;
  progressMat: THREE.ShaderMaterial;
  open: number;
}

interface HazardView {
  overlay: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  arcs: THREE.LineSegments;
  arcPos: Float32Array;
  w: number;
  d: number;
  cx: number;
  cz: number;
}

export class ArenaView {
  readonly root = new THREE.Group();
  private readonly map: MapDef;
  private crates!: THREE.InstancedMesh;
  private crateStripes!: THREE.InstancedMesh;
  private crateScale: number[] = [];
  private barrels!: THREE.InstancedMesh;
  private barrelCaps!: THREE.InstancedMesh;
  private barrelScale: number[] = [];
  private doors: DoorView[] = [];
  private pads: PadView[] = [];
  private hazards: HazardView[] = [];
  private cells!: THREE.InstancedMesh;
  private cellGlow!: THREE.InstancedMesh;
  private core!: THREE.Group;
  private pods: { group: THREE.Group; holo: THREE.Group; ring: THREE.Mesh; ringMat: THREE.MeshBasicMaterial; weapon: string; x: number; y: number }[] = [];
  private reactorRings: THREE.Mesh[] = [];
  private reactorMat!: THREE.MeshStandardMaterial;
  private coreWarn!: THREE.Mesh;
  private beacon!: THREE.Group;
  /** Tutorial objective marker (null = hidden). */
  beaconAt: { x: number; y: number } | null = null;
  private time = 0;
  /** Local player's extraction progress for the pad ring. */
  localExtract = { pad: -1, progress: 0 };

  constructor(map: MapDef, world: World, shadows: boolean) {
    this.map = map;
    this.buildGround();
    this.buildWalls(shadows);
    this.buildPillars(shadows);
    this.buildDecals();
    this.buildCrates(world, shadows);
    this.buildBarrels(world, shadows);
    this.buildDoors(world);
    this.buildHazards(world);
    this.buildPads(world);
    this.buildPickups();
    this.buildPods(world);
  }

  // ------------------------------------------------------------------ static
  private buildGround(): void {
    const m = getMaterials();
    const map = this.map;
    const floor = new THREE.Mesh(planeFlat(map.halfW * 2 + 2, map.halfH * 2 + 2), m.floor);
    floor.receiveShadow = true;
    floor.name = 'floor';
    this.root.add(floor);
    const outer = new THREE.Mesh(planeFlat(260, 220), new THREE.MeshStandardMaterial({ color: 0x0b0d10, roughness: 1 }));
    outer.position.y = -0.02;
    this.root.add(outer);
  }

  private buildWalls(shadows: boolean): void {
    const m = getMaterials();
    const groups: Record<string, THREE.BufferGeometry[]> = {
      perimeter: [],
      hallWall: [],
      c0: [],
      c1: [],
      c2: [],
      machine: [],
      cover: [],
      stripe: [],
      dark: [],
      orange: [],
      blue: [],
      red: [],
    };
    const push = (k: string, g: THREE.BufferGeometry) => groups[k]!.push(g);
    for (const w of this.map.walls) this.wallPieces(w, push);
    const add = (k: string, mat: THREE.Material, cast = true) => {
      if (!groups[k]!.length) return;
      const mesh = new THREE.Mesh(merge(groups[k]!), mat);
      mesh.castShadow = shadows && cast;
      mesh.receiveShadow = shadows;
      mesh.name = `walls-${k}`;
      this.root.add(mesh);
    };
    add('perimeter', m.perimeter);
    add('hallWall', m.hallWall);
    add('c0', m.container[0]!);
    add('c1', m.container[1]!);
    add('c2', m.container[2]!);
    add('machine', m.machine);
    add('cover', m.cover);
    add('stripe', m.stripe);
    add('dark', m.darkMetal);
    add('orange', m.emissiveOrange, false);
    add('blue', m.emissiveBlue, false);
    add('red', m.emissiveRed, false);
  }

  private wallPieces(w: WallDef, push: (k: string, g: THREE.BufferGeometry) => void): void {
    const { minX, minY, maxX, maxY, height: h } = w;
    const wx = maxX - minX;
    const wy = maxY - minY;
    const long = Math.max(wx, wy);
    const alongX = wx >= wy;
    switch (w.style) {
      case 'perimeter': {
        push('perimeter', boxGeomTiled(minX, minY, maxX, maxY, 0, h, 3));
        // Inner light strip + structural ribs.
        if (alongX) {
          const strip = minY > 0 ? boxGeom(minX, minY - 0.06, maxX, minY, h - 0.35, h - 0.25) : boxGeom(minX, maxY, maxX, maxY + 0.06, h - 0.35, h - 0.25);
          push('orange', strip);
          for (let x = Math.ceil(minX / 4) * 4; x < maxX; x += 4) push('dark', boxGeom(x - 0.18, minY - 0.12, x + 0.18, maxY + 0.12, 0, h + 0.15));
        } else {
          const strip = minX > 0 ? boxGeom(minX - 0.06, minY, minX, maxY, h - 0.35, h - 0.25) : boxGeom(maxX, minY, maxX + 0.06, maxY, h - 0.35, h - 0.25);
          push('orange', strip);
          for (let y = Math.ceil(minY / 4) * 4; y < maxY; y += 4) push('dark', boxGeom(minX - 0.12, y - 0.18, maxX + 0.12, y + 0.18, 0, h + 0.15));
        }
        break;
      }
      case 'container': {
        const k = `c${w.variant % 3}`;
        const g = boxGeom(minX, minY, maxX, maxY, 0, h);
        scaleUV(g, Math.max(1, Math.round(long / 2.4)), 1);
        push(k, g);
        // Frame: corner posts and roof rails.
        const t = 0.12;
        for (const [x, y] of [
          [minX, minY],
          [maxX, minY],
          [minX, maxY],
          [maxX, maxY],
        ] as const) {
          push('dark', boxGeom(x - t, y - t, x + t, y + t, 0, h + 0.04));
        }
        push('dark', boxGeom(minX - t, minY - t, maxX + t, minY + t, h - 0.1, h + 0.05));
        push('dark', boxGeom(minX - t, maxY - t, maxX + t, maxY + t, h - 0.1, h + 0.05));
        // Door end with locking bars.
        if (alongX) {
          push('dark', boxGeom(maxX - 0.02, minY + 0.3, maxX + 0.05, minY + 0.38, 0.2, h - 0.2));
          push('dark', boxGeom(maxX - 0.02, maxY - 0.38, maxX + 0.05, maxY - 0.3, 0.2, h - 0.2));
        } else {
          push('dark', boxGeom(minX + 0.3, maxY - 0.02, minX + 0.38, maxY + 0.05, 0.2, h - 0.2));
          push('dark', boxGeom(maxX - 0.38, maxY - 0.02, maxX - 0.3, maxY + 0.05, 0.2, h - 0.2));
        }
        break;
      }
      case 'hallWall': {
        push('hallWall', boxGeomTiled(minX, minY, maxX, maxY, 0, h, 2.4));
        push('dark', boxGeom(minX - 0.05, minY - 0.05, maxX + 0.05, maxY + 0.05, h - 0.12, h + 0.06));
        // Blue status strip along the top.
        const e = 0.015;
        push('blue', boxGeom(minX - e, minY - e, maxX + e, maxY + e, h - 0.32, h - 0.26));
        break;
      }
      case 'machine': {
        push('machine', boxGeomTiled(minX, minY, maxX, maxY, 0, h * 0.75, 2));
        const ix = wx * 0.18;
        const iy = wy * 0.18;
        push('dark', boxGeom(minX + ix, minY + iy, maxX - ix, maxY - iy, h * 0.75, h));
        // Vents and status lights.
        push('orange', boxGeom(minX + ix * 1.4, minY - 0.02, maxX - ix * 1.4, minY + 0.02, h * 0.45, h * 0.5));
        push('orange', boxGeom(minX + ix * 1.4, maxY - 0.02, maxX - ix * 1.4, maxY + 0.02, h * 0.45, h * 0.5));
        push('dark', cylinderAt(maxX - ix * 1.6, maxY - iy * 1.6, 0.16, h, h + 0.35, 10));
        push('red', boxGeom(minX + ix * 1.2 - 0.05, minY + iy * 1.2 - 0.05, minX + ix * 1.2 + 0.05, minY + iy * 1.2 + 0.05, h, h + 0.06));
        break;
      }
      case 'cover': {
        push('cover', boxGeom(minX, minY, maxX, maxY, 0, h - 0.22));
        const s = boxGeom(minX - 0.02, minY - 0.02, maxX + 0.02, maxY + 0.02, h - 0.22, h);
        scaleUV(s, Math.max(1, Math.round(long * 1.4)), 1);
        push('stripe', s);
        break;
      }
      case 'gantry': {
        push('machine', boxGeomTiled(minX, minY, maxX, maxY, 0, h, 2));
        const s = boxGeom(minX - 0.02, minY - 0.02, maxX + 0.02, maxY + 0.02, h, h + 0.12);
        scaleUV(s, Math.max(1, Math.round(long * 1.4)), 1);
        push('stripe', s);
        for (let i = 0; i <= 3; i++) {
          const x = minX + 0.3 + ((wx - 0.6) * i) / 3;
          push('dark', boxGeom(x - 0.16, minY - 0.16, x + 0.16, maxY + 0.16, 0, h + 0.5));
          push('orange', boxGeom(x - 0.07, minY - 0.07, x + 0.07, maxY + 0.07, h + 0.5, h + 0.62));
        }
        break;
      }
    }
  }

  private buildPillars(shadows: boolean): void {
    const m = getMaterials();
    const dark: THREE.BufferGeometry[] = [];
    const concrete: THREE.BufferGeometry[] = [];
    const stripe: THREE.BufferGeometry[] = [];
    const orange: THREE.BufferGeometry[] = [];
    for (const p of this.map.pillars) {
      if (p.style === 'reactor') {
        dark.push(cylinderAt(p.x, p.y, p.r + 0.5, 0, 0.35, 32));
        dark.push(cylinderAt(p.x, p.y, p.r, 0.35, p.height, 24, p.r * 0.85));
        dark.push(cylinderAt(p.x, p.y, p.r * 0.95, p.height, p.height + 0.3, 24));
        // Coolant pipes.
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          dark.push(cylinderAt(p.x + Math.cos(a) * (p.r + 0.15), p.y + Math.sin(a) * (p.r + 0.15), 0.12, 0.35, p.height - 0.3, 8));
        }
        this.reactorMat = m.reactorCore.clone();
        for (let i = 0; i < 3; i++) {
          const ring = new THREE.Mesh(new THREE.CylinderGeometry(p.r * (1.03 - i * 0.04), p.r * (1.03 - i * 0.04), 0.14, 28, 1, true), this.reactorMat);
          toWorld(p.x, p.y, 1.1 + i * 1.1, ring.position);
          this.root.add(ring);
          this.reactorRings.push(ring);
        }
      } else if (p.style === 'pillar') {
        concrete.push(cylinderAt(p.x, p.y, p.r, 0, p.height, 16));
        const s = cylinderAt(p.x, p.y, p.r + 0.02, 0.2, 0.6, 16);
        scaleUV(s, 4, 1);
        stripe.push(s);
      } else {
        dark.push(cylinderAt(p.x, p.y, p.r, 0, p.height, 20));
        dark.push(cylinderAt(p.x, p.y, p.r * 0.7, p.height, p.height + 0.35, 20, p.r * 0.2));
        orange.push(cylinderAt(p.x, p.y, p.r + 0.02, p.height * 0.6, p.height * 0.6 + 0.08, 20));
      }
    }
    const add = (list: THREE.BufferGeometry[], mat: THREE.Material, cast = true) => {
      if (!list.length) return;
      const mesh = new THREE.Mesh(merge(list), mat);
      mesh.castShadow = shadows && cast;
      mesh.receiveShadow = shadows;
      this.root.add(mesh);
    };
    add(dark, m.darkMetal);
    add(concrete, m.concrete);
    add(stripe, m.stripe);
    add(orange, m.emissiveOrange, false);
  }

  private buildDecals(): void {
    const tx = getTextures();
    const map = this.map;
    // Warm light pools under overhead lamps (one instanced draw).
    const pool = new THREE.InstancedMesh(planeFlat(7, 7), additive(tx.glow, 0xffb36b, 0.16), map.lamps.length);
    map.lamps.forEach((l, i) => {
      tmpM.makeTranslation(l.x, 0.02, -l.y);
      pool.setMatrixAt(i, tmpM);
    });
    this.root.add(pool);
    // Reactor platform ring.
    const ringMat = additive(null, PALETTE.orange, 0.35);
    for (let i = 0; i < 8; i++) {
      const seg = new THREE.Mesh(ringFlat(2.55, 2.75, 8, (i / 8) * Math.PI * 2 + 0.08, Math.PI / 4 - 0.16), ringMat);
      seg.position.y = 0.025;
      this.root.add(seg);
    }
    const plate = new THREE.Mesh(new THREE.CircleGeometry(5.5, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x1b1f25, roughness: 0.6, metalness: 0.6, map: tx.grate, transparent: true, opacity: 0.55 }));
    plate.position.y = 0.012;
    plate.receiveShadow = true;
    this.root.add(plate);
    // Sector names painted on the floor (mirrored for both halves).
    const labels: [string, number, number, number][] = [
      ['LOADING BAY', -19, 4.4, 0],
      ['MACHINE HALL', 18, 7.2, 0],
      ['GANTRY', 0, 13.6, 0],
      ['REACTOR', 0, -6.3, 0],
    ];
    for (const [text, x, y] of labels) {
      for (const s of [1, -1]) {
        if (text === 'REACTOR' && s === -1) continue;
        const mat = new THREE.MeshBasicMaterial({ map: textTexture(text), transparent: true, depthWrite: false, opacity: 0.9 });
        const mesh = new THREE.Mesh(planeFlat(5.6, 1.4), mat);
        mesh.position.set(x * s, 0.03, -y * s);
        if (s === -1) mesh.rotation.y = Math.PI;
        this.root.add(mesh);
      }
    }
    // Painted bay lines (hazard stripes) along key lanes.
    const stripeGeo: THREE.BufferGeometry[] = [];
    for (const s of [1, -1]) {
      for (const [x, y, w, d] of [
        [-19, 10.2, 7, 0.18],
        [18, 4.0, 10, 0.18],
        [-26.6, 4.6, 0.18, 4],
      ] as const) {
        const g = planeFlat(w, d);
        scaleUV(g, Math.max(1, Math.round(Math.max(w, d) * 1.2)), 1);
        g.translate(x * s, 0.022, -y * s);
        stripeGeo.push(g);
      }
    }
    this.root.add(new THREE.Mesh(merge(stripeGeo), getMaterials().stripe));
  }

  // ------------------------------------------------------------------ dynamic
  private buildCrates(world: World, shadows: boolean): void {
    const m = getMaterials();
    const n = world.crates.length;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    geo.translate(0, 0.5, 0);
    this.crates = new THREE.InstancedMesh(geo, withCutout(m.crate.clone()), n);
    this.crates.castShadow = shadows;
    this.crates.receiveShadow = shadows;
    const sg = new THREE.BoxGeometry(1.02, 0.12, 1.02);
    sg.translate(0, 0.72, 0);
    this.crateStripes = new THREE.InstancedMesh(sg, m.emissiveOrange, n);
    this.crateScale = world.crates.map(() => 1);
    this.root.add(this.crates, this.crateStripes);
  }

  private buildBarrels(world: World, shadows: boolean): void {
    const m = getMaterials();
    const n = world.barrels.length;
    const g = new THREE.CylinderGeometry(0.45, 0.45, 1.05, 16);
    g.translate(0, 0.525, 0);
    this.barrels = new THREE.InstancedMesh(g, m.barrel, n);
    this.barrels.castShadow = shadows;
    const cg = new THREE.CylinderGeometry(0.47, 0.47, 0.1, 16);
    cg.translate(0, 0.78, 0);
    this.barrelCaps = new THREE.InstancedMesh(cg, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), n);
    for (let i = 0; i < n; i++) this.barrelCaps.setColorAt(i, tmpC.set(0xffc14d));
    this.barrelScale = world.barrels.map(() => 1);
    this.root.add(this.barrels, this.barrelCaps);
  }

  private buildDoors(world: World): void {
    const m = getMaterials();
    for (const d of world.doors) {
      const w = d.maxX - d.minX;
      const h = d.maxY - d.minY;
      const horizontal = w >= h;
      const shutter = d.mode === 'shutter';
      const light = new THREE.Mesh(new THREE.BoxGeometry(horizontal ? w : 0.08, 0.06, horizontal ? 0.08 : h), additive(null, PALETTE.orange, 1));
      const cx = (d.minX + d.maxX) / 2;
      const cy = (d.minY + d.maxY) / 2;
      light.position.set(cx, 2.5, -cy);
      let a: THREE.Mesh;
      let b2: THREE.Mesh | null = null;
      if (shutter) {
        const geo = new THREE.BoxGeometry(horizontal ? w : 0.3, 2.3, horizontal ? 0.3 : h);
        scaleUV(geo, 3, 1);
        a = new THREE.Mesh(geo, m.stripe);
        a.position.set(cx, 1.15, -cy);
      } else {
        const half = new THREE.BoxGeometry(horizontal ? w / 2 : 0.22, 2.2, horizontal ? 0.22 : h / 2);
        a = new THREE.Mesh(half, m.hallWall);
        b2 = new THREE.Mesh(half, m.hallWall);
        this.root.add(b2);
      }
      this.root.add(a, light);
      this.doors.push({ a, b: b2, light, horizontal, shutter, shown: -1 });
    }
  }

  private buildHazards(world: World): void {
    const m = getMaterials();
    for (const h of world.hazards) {
      const w = h.maxX - h.minX;
      const d = h.maxY - h.minY;
      const cx = (h.minX + h.maxX) / 2;
      const cy = (h.minY + h.maxY) / 2;
      const grate = new THREE.Mesh(planeFlat(w, d), m.grate);
      grate.position.set(cx, 0.015, -cy);
      grate.receiveShadow = true;
      const frame: THREE.BufferGeometry[] = [];
      for (const [x0, y0, x1, y1] of [
        [h.minX - 0.2, h.minY - 0.2, h.maxX + 0.2, h.minY],
        [h.minX - 0.2, h.maxY, h.maxX + 0.2, h.maxY + 0.2],
      ] as const) {
        const g = planeFlat(x1 - x0, y1 - y0);
        scaleUV(g, Math.round((x1 - x0) * 1.2), 1);
        g.translate((x0 + x1) / 2, 0.02, -(y0 + y1) / 2);
        frame.push(g);
      }
      const frameMesh = new THREE.Mesh(merge(frame), m.stripe);
      const mat = additive(getTextures().grate, 0x35b8ff, 0);
      const overlay = new THREE.Mesh(planeFlat(w, d), mat);
      overlay.position.set(cx, 0.04, -cy);
      const arcPos = new Float32Array(16 * 2 * 3);
      const lg = new THREE.BufferGeometry();
      lg.setAttribute('position', new THREE.BufferAttribute(arcPos, 3));
      const arcs = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0xcdeeff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, toneMapped: false }));
      arcs.visible = false;
      this.root.add(grate, frameMesh, overlay, arcs);
      this.hazards.push({ overlay, mat, arcs, arcPos, w, d, cx, cz: -cy });
    }
  }

  private buildPads(world: World): void {
    const tx = getTextures();
    for (const p of world.pads) {
      const group = new THREE.Group();
      toWorld(p.x, p.y, 0, group.position);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.3, 0.08, 40), new THREE.MeshStandardMaterial({ color: 0x1a1f26, roughness: 0.5, metalness: 0.7 }));
      base.position.y = 0.04;
      base.receiveShadow = true;
      const ringMat = additive(tx.ring, PALETTE.blue, 0.25);
      const ring = new THREE.Mesh(planeFlat(4.6, 4.6), ringMat);
      ring.position.y = 0.1;
      const beamMat = additive(tx.beam, PALETTE.blue, 0);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.0, 7, 32, 1, true), beamMat);
      beam.position.y = 3.5;
      const progressMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uProgress: { value: 0 }, uColor: { value: new THREE.Color(PALETTE.white) } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: `varying vec2 vUv; uniform float uProgress; uniform vec3 uColor;
          void main(){ vec2 p = vUv - 0.5; float r = length(p) * 2.0; float a = atan(p.x, p.y) / 6.2831853 + 0.5;
            float band = smoothstep(0.80, 0.84, r) * (1.0 - smoothstep(0.94, 0.98, r));
            float fill = step(a, uProgress);
            gl_FragColor = vec4(uColor * band * (0.25 + 0.95 * fill), band * (0.25 + 0.75 * fill)); }`,
      });
      const progress = new THREE.Mesh(planeFlat(4.4, 4.4), progressMat);
      progress.position.y = 0.12;
      progress.rotation.y = Math.PI;
      progress.visible = false;
      group.add(base, ring, beam, progress);
      this.root.add(group);
      this.pads.push({ group, ring, ringMat, beam, beamMat, progress, progressMat, open: 0 });
    }
  }

  private buildPickups(): void {
    const tx = getTextures();
    const max = 96;
    const g = new THREE.OctahedronGeometry(0.28, 0);
    g.scale(1, 1.5, 1);
    this.cells = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0x2a1400, emissive: PALETTE.orange, emissiveIntensity: 2.6, roughness: 0.3 }), max);
    this.cells.count = 0;
    this.cells.frustumCulled = false;
    this.cellGlow = new THREE.InstancedMesh(planeFlat(1.6, 1.6), additive(tx.glow, PALETTE.orange, 0.55), max);
    this.cellGlow.count = 0;
    this.cellGlow.frustumCulled = false;
    this.root.add(this.cells, this.cellGlow);

    this.core = new THREE.Group();
    const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 1), new THREE.MeshStandardMaterial({ color: 0x331a00, emissive: 0xffa040, emissiveIntensity: 3.5, flatShading: true }));
    orb.position.y = 1.2;
    const r1 = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.04, 6, 40), additive(null, PALETTE.orange, 1));
    r1.position.y = 1.2;
    const r2 = r1.clone();
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.9, 10, 20, 1, true), additive(tx.beam, PALETTE.orange, 0.6));
    beam.position.y = 5;
    const halo = new THREE.Mesh(planeFlat(4, 4), additive(tx.glow, PALETTE.orange, 0.7));
    halo.position.y = 0.05;
    this.core.add(orb, r1, r2, beam, halo);
    this.core.visible = false;
    this.root.add(this.core);
    this.coreWarn = new THREE.Mesh(planeFlat(3.4, 3.4), additive(tx.ring, PALETTE.orange, 0));
    this.coreWarn.position.y = 0.06;
    this.root.add(this.coreWarn);
    this.beacon = new THREE.Group();
    const bRing = new THREE.Mesh(planeFlat(3, 3), additive(tx.ring, 0xffffff, 0.9));
    bRing.position.y = 0.07;
    const bBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.6, 8, 16, 1, true), additive(tx.beam, PALETTE.blue, 0.8));
    bBeam.position.y = 4;
    this.beacon.add(bRing, bBeam);
    this.beacon.visible = false;
    this.root.add(this.beacon);
  }

  private buildPods(world: World): void {
    const tx = getTextures();
    for (const pk of world.pickups) {
      if (pk.kind !== 'weapon' || !pk.weapon) continue;
      const group = new THREE.Group();
      toWorld(pk.x, pk.y, 0, group.position);
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.75, 0.45, 6), new THREE.MeshStandardMaterial({ color: 0x2a3039, roughness: 0.4, metalness: 0.85 }));
      ped.position.y = 0.22;
      const color = WEAPON_COLORS[pk.weapon];
      const ringMat = additive(tx.ring, color, 0.7);
      const ring = new THREE.Mesh(planeFlat(2.4, 2.4), ringMat);
      ring.position.y = 0.03;
      const holo = new THREE.Group();
      const wg = weaponGeometry(pk.weapon);
      const holoMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      const w1 = new THREE.Mesh(wg.body, holoMat);
      const w2 = new THREE.Mesh(wg.glow, holoMat);
      holo.add(w1, w2);
      holo.scale.setScalar(1.6);
      holo.position.y = 1.15;
      group.add(ped, ring, holo);
      this.root.add(group);
      this.pods.push({ group, holo, ring, ringMat, weapon: pk.weapon, x: pk.x, y: pk.y });
    }
  }

  // ------------------------------------------------------------------ update
  update(world: World, dt: number, reduceFlashes: boolean): void {
    this.time += dt;
    const t = this.time;

    // Reactor pulse.
    if (this.reactorMat) {
      this.reactorMat.emissiveIntensity = 2.2 + Math.sin(t * 2.2) * (reduceFlashes ? 0.3 : 0.9);
      this.reactorRings.forEach((r, i) => (r.rotation.y = t * (0.4 + i * 0.25)));
    }

    // Crates (pop in/out).
    world.crates.forEach((c, i) => {
      const target = c.alive ? 1 : 0;
      const cur = this.crateScale[i]!;
      const next = target > cur ? Math.min(1, cur + dt * 4) : 0;
      this.crateScale[i] = next;
      const w = (c.maxX - c.minX) * next;
      const d = (c.maxY - c.minY) * next;
      const s = Math.max(0.0001, next);
      tmpP.set((c.minX + c.maxX) / 2, 0, -(c.minY + c.maxY) / 2);
      tmpS.set(Math.max(0.0001, w), 1.1 * s, Math.max(0.0001, d));
      tmpM.compose(tmpP, tmpQ.identity(), tmpS);
      this.crates.setMatrixAt(i, tmpM);
      tmpS.set(Math.max(0.0001, w), 1.1 * s, Math.max(0.0001, d));
      this.crateStripes.setMatrixAt(i, tmpM);
    });
    this.crates.instanceMatrix.needsUpdate = true;
    this.crateStripes.instanceMatrix.needsUpdate = true;

    // Barrels (+ fuse flash).
    world.barrels.forEach((b, i) => {
      const cur = this.barrelScale[i]!;
      const next = b.alive ? Math.min(1, cur + dt * 3) : 0;
      this.barrelScale[i] = next;
      const s = Math.max(0.0001, next);
      tmpP.set(b.x, 0, -b.y);
      let wob = 0;
      if (b.fuse >= 0) wob = Math.sin(t * 60) * 0.04;
      tmpS.set(s + wob, s, s + wob);
      tmpM.compose(tmpP, tmpQ.identity(), tmpS);
      this.barrels.setMatrixAt(i, tmpM);
      this.barrelCaps.setMatrixAt(i, tmpM);
      const flash = b.fuse >= 0 ? (Math.sin(t * (reduceFlashes ? 14 : 40)) > 0 ? 1 : 0) : 0;
      this.barrelCaps.setColorAt(i, flash ? tmpC.set(0xffffff) : tmpC.set(0xffa21f));
    });
    this.barrels.instanceMatrix.needsUpdate = true;
    this.barrelCaps.instanceMatrix.needsUpdate = true;
    if (this.barrelCaps.instanceColor) this.barrelCaps.instanceColor.needsUpdate = true;

    // Doors.
    world.doors.forEach((d, i) => {
      const v = this.doors[i]!;
      const cx = (d.minX + d.maxX) / 2;
      const cy = (d.minY + d.maxY) / 2;
      const o = d.open;
      if (v.shutter) {
        v.a.position.y = 1.15 - o * 2.25;
      } else {
        const w = d.maxX - d.minX;
        const h = d.maxY - d.minY;
        const slide = o * 0.95;
        if (v.horizontal) {
          v.a.position.set(cx - w / 4 - (slide * w) / 2, 1.1, -cy);
          v.b!.position.set(cx + w / 4 + (slide * w) / 2, 1.1, -cy);
        } else {
          v.a.position.set(cx, 1.1, -(cy - h / 4 - (slide * h) / 2));
          v.b!.position.set(cx, 1.1, -(cy + h / 4 + (slide * h) / 2));
        }
      }
      const blocks = o < 0.6;
      (v.light.material as THREE.MeshBasicMaterial).color.set(blocks ? PALETTE.orange : PALETTE.blue);
    });

    // Hazards.
    world.hazards.forEach((h, i) => {
      const v = this.hazards[i]!;
      if (h.state === 'idle') {
        v.mat.opacity = 0;
        v.arcs.visible = false;
      } else if (h.state === 'warn') {
        const blink = reduceFlashes ? 0.35 + 0.15 * Math.sin(t * 8) : Math.sin(t * 22) > 0 ? 0.55 : 0.12;
        v.mat.color.set(PALETTE.yellow);
        v.mat.opacity = blink;
        v.arcs.visible = false;
      } else {
        v.mat.color.set(0x7fd3ff);
        v.mat.opacity = reduceFlashes ? 0.6 : 0.55 + Math.random() * 0.35;
        v.arcs.visible = true;
        if (Math.random() < 0.5) this.randomArcs(v);
      }
    });

    // Extraction pads.
    world.pads.forEach((p, i) => {
      const v = this.pads[i]!;
      const target = p.state === 'open' ? 1 : 0;
      v.open += (target - v.open) * Math.min(1, dt * 4);
      const color = p.contested ? PALETTE.red : PALETTE.blue;
      v.ringMat.color.set(color);
      v.ringMat.opacity = 0.18 + v.open * (0.55 + 0.25 * Math.sin(t * 3));
      v.beamMat.color.set(color);
      v.beamMat.opacity = v.open * (0.42 + 0.1 * Math.sin(t * 2.5));
      v.beam.visible = v.open > 0.02;
      v.beam.rotation.y = t * 0.6;
      v.ring.rotation.y = -t * 0.4;
      const mine = this.localExtract.pad === p.id;
      v.progress.visible = p.state === 'open';
      v.progressMat.uniforms.uProgress!.value = mine ? this.localExtract.progress : 0;
      (v.progressMat.uniforms.uColor!.value as THREE.Color).set(mine ? PALETTE.white : color);
    });

    // Pickups.
    let n = 0;
    let coreVisible = false;
    for (const pk of world.pickups) {
      if (!pk.active) continue;
      if (pk.kind === 'core') {
        coreVisible = true;
        this.core.position.set(pk.x, 0, -pk.y);
        this.core.children[0]!.rotation.y = t * 1.5;
        this.core.children[1]!.rotation.set(t * 1.2, t * 0.8, 0);
        this.core.children[2]!.rotation.set(-t * 0.9, 0, t * 1.1);
        continue;
      }
      if (pk.kind !== 'cell' && pk.kind !== 'shard') continue;
      if (n >= 96) break;
      const shard = pk.kind === 'shard';
      const s = shard ? 0.6 : 1;
      const bob = Math.sin(t * 3 + pk.id) * 0.12;
      tmpQ.setFromAxisAngle(UP, t * 2 + pk.id);
      tmpP.set(pk.x, 0.75 + bob, -pk.y);
      tmpS.set(s, s, s);
      tmpM.compose(tmpP, tmpQ, tmpS);
      this.cells.setMatrixAt(n, tmpM);
      tmpP.set(pk.x, 0.05, -pk.y);
      tmpQ.identity();
      const gs = s * (0.85 + 0.15 * Math.sin(t * 4 + pk.id));
      tmpS.set(gs, 1, gs);
      tmpM.compose(tmpP, tmpQ, tmpS);
      this.cellGlow.setMatrixAt(n, tmpM);
      n++;
    }
    this.cells.count = n;
    this.cellGlow.count = n;
    this.cells.instanceMatrix.needsUpdate = true;
    this.cellGlow.instanceMatrix.needsUpdate = true;
    this.core.visible = coreVisible;

    // Core landing warning.
    const warnMat = this.coreWarn.material as THREE.MeshBasicMaterial;
    if (world.pendingCore) {
      this.coreWarn.position.set(world.pendingCore.x, 0.06, -world.pendingCore.y);
      warnMat.opacity = 0.4 + 0.4 * Math.sin(t * 8);
      this.coreWarn.scale.setScalar(1 + 0.15 * Math.sin(t * 4));
    } else {
      warnMat.opacity = 0;
    }

    // Tutorial beacon.
    this.beacon.visible = !!this.beaconAt;
    if (this.beaconAt) {
      this.beacon.position.set(this.beaconAt.x, 0, -this.beaconAt.y);
      this.beacon.children[0]!.scale.setScalar(1 + 0.12 * Math.sin(t * 5));
      this.beacon.rotation.y = t;
    }

    // Weapon pods.
    for (const pod of this.pods) {
      const pk = world.pickups.find((p) => p.kind === 'weapon' && p.x === pod.x && p.y === pod.y);
      const active = !!pk?.active;
      pod.holo.visible = active;
      pod.holo.rotation.y = t * 1.2;
      pod.holo.position.y = 1.15 + Math.sin(t * 2) * 0.08;
      pod.ringMat.opacity = active ? 0.55 + 0.2 * Math.sin(t * 3) : 0.12;
    }
  }

  private randomArcs(v: HazardView): void {
    const p = v.arcPos;
    for (let i = 0; i < 16; i++) {
      const x = v.cx + (Math.random() - 0.5) * v.w;
      const z = v.cz + (Math.random() - 0.5) * v.d;
      const k = i * 6;
      p[k] = x;
      p[k + 1] = 0.08 + Math.random() * 0.25;
      p[k + 2] = z;
      p[k + 3] = x + (Math.random() - 0.5) * 1.4;
      p[k + 4] = 0.08 + Math.random() * 0.4;
      p[k + 5] = z + (Math.random() - 0.5) * 0.8;
    }
    (v.arcs.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }
}
