/**
 * Game renderer: owns the WebGL context, scene, camera rig, post chain and
 * all views. Reads the simulation (never writes it) and interpolates
 * between fixed ticks for smooth motion at any display refresh rate.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { QUALITY, type QualityId, type QualityProfile } from '../config/graphics';
import type { Player, SimEvent } from '../sim/types';
import type { World } from '../sim/world';
import { ArenaView } from './arena';
import { CameraRig } from './camera';
import { CharacterView } from './character';
import { cutout, PALETTE } from './materials';
import { PostFX } from './post';
import { Vfx, type VfxHooks } from './vfx';
import { CHARACTERS } from '../config/characters';
import { WEAPONS } from '../config/weapons';

export interface FrameUi {
  aiming: boolean;
  firing: boolean;
  aimX: number;
  aimY: number;
  autoTarget: Player | null;
  reduceFlashes: boolean;
  shakeScale: number;
}

export class GameRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly rig = new CameraRig();
  quality: QualityProfile;
  private post: PostFX | null = null;
  private vfx: Vfx | null = null;
  private arena: ArenaView | null = null;
  private chars: CharacterView[] = [];
  private world: World | null = null;
  private localId = -1;
  private readonly sun: THREE.DirectionalLight;
  readonly envMap: THREE.Texture;
  private readonly hemi: THREE.HemisphereLight;
  private time = 0;
  private scale = 1;
  private frameEma = 1 / 60;
  private slowFor = 0;
  private fastFor = 0;
  targetFrameTime = 1 / 60;
  private width = 1;
  private height = 1;
  private readonly tmpV = new THREE.Vector3();
  private readonly hooks: VfxHooks;
  private odVisual = 0;
  /** Spectate target when the local player is dead or absent. */
  focusId = -1;

  constructor(canvas: HTMLCanvasElement, quality: QualityId) {
    this.quality = QUALITY[quality];
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: this.quality.antialias, powerPreference: 'high-performance', stencil: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.info.autoReset = false;
    this.scene.background = new THREE.Color(PALETTE.carbon);
    this.scene.fog = new THREE.Fog(PALETTE.carbon, 42, 90);
    // Image-based lighting: without it metallic surfaces render almost black.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    this.scene.environment = this.envMap;
    this.scene.environmentIntensity = 0.55;
    this.hemi = new THREE.HemisphereLight(0xb4c8dc, 0x1b1f25, 1.3);
    this.scene.add(this.hemi);
    this.scene.add(new THREE.AmbientLight(0x404a58, 0.35));
    this.sun = new THREE.DirectionalLight(0xfff0dc, 2.6);
    this.sun.position.set(-12, 30, 14);
    this.scene.add(this.sun, this.sun.target);
    this.hooks = this.makeHooks();
    this.applyQuality(quality);
  }

  applyQuality(id: QualityId): void {
    const q = QUALITY[id];
    this.quality = q;
    this.scale = q.renderScale;
    this.renderer.shadowMap.enabled = q.shadows;
    this.sun.castShadow = q.shadows;
    if (q.shadows) {
      this.sun.shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize);
      const c = this.sun.shadow.camera;
      c.left = -26;
      c.right = 26;
      c.top = 26;
      c.bottom = -26;
      c.near = 1;
      c.far = 80;
      c.updateProjectionMatrix();
      this.sun.shadow.bias = -0.0006;
      this.sun.shadow.normalBias = 0.02;
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.post?.dispose();
    this.post = q.post ? new PostFX(this.renderer, this.scene, this.rig.camera, q.bloom) : null;
    this.targetFrameTime = 1 / q.fps;
    // Material programs depend on shadow settings: force recompilation.
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(m)) m.forEach((x) => (x.needsUpdate = true));
      else if (m) m.needsUpdate = true;
    });
    this.resize(this.width, this.height);
  }

  attach(world: World, localId: number): void {
    this.detach();
    this.world = world;
    this.localId = localId;
    this.focusId = localId;
    this.arena = new ArenaView(world.map, world, this.quality.shadows);
    this.scene.add(this.arena.root);
    this.vfx = new Vfx(this.quality.particles, this.quality.pointLights);
    this.scene.add(this.vfx.root);
    this.vfx.setViewport(this.height * this.renderer.getPixelRatio(), this.rig.camera.fov);
    this.chars = world.players.map((p) => {
      const c = new CharacterView(p.character, p.id === localId);
      c.setWeapon(p.weapon);
      this.scene.add(c.root);
      for (const g of c.ghostMeshes) this.scene.add(g);
      return c;
    });
    const focus = world.players[localId] ?? world.players[0]!;
    this.rig.snap(focus.x, focus.y);
    this.rig.intro = world.phase === 'intro' ? 0 : 1;
    this.rig.outro = 0;
  }

  detach(): void {
    if (this.arena) this.scene.remove(this.arena.root);
    if (this.vfx) this.scene.remove(this.vfx.root);
    for (const c of this.chars) {
      this.scene.remove(c.root);
      for (const g of c.ghostMeshes) this.scene.remove(g);
      c.dispose();
    }
    this.chars = [];
    this.arena = null;
    this.vfx = null;
    this.world = null;
  }

  resize(w: number, h: number): void {
    this.width = Math.max(1, w);
    this.height = Math.max(1, h);
    const pr = Math.min(window.devicePixelRatio || 1, this.quality.pixelRatioCap) * this.scale;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(this.width, this.height, false);
    this.post?.setSize(this.width, this.height, pr);
    this.rig.setAspect(this.width / this.height);
    this.vfx?.setViewport(this.height * pr, this.rig.camera.fov);
  }

  get pixelRatio(): number {
    return this.renderer.getPixelRatio();
  }

  get renderScale(): number {
    return this.scale;
  }

  private makeHooks(): VfxHooks {
    return {
      shake: (a) => this.rig.addTrauma(a),
      kick: (dx, dy, s) => this.rig.kick(dx, dy, s * this.rig.shakeScale),
      pulse: () => this.post?.triggerPulse(),
      characterShot: (id, s) => this.chars[id]?.onShot(s),
      characterHit: (id, dx, dy) => this.chars[id]?.onHit(dx, dy),
      characterShield: (id) => this.chars[id]?.onShieldBlock(),
      characterDash: (id, d) => this.chars[id]?.startGhosts(d),
      characterSpawn: (id) => this.chars[id]?.onSpawn(),
      characterDeath: (id) => this.chars[id]?.onDeath(),
      muzzle: (id, out) => {
        const c = this.chars[id];
        if (c) return c.muzzleWorld(out);
        const p = this.world?.players[id];
        return out.set(p?.x ?? 0, 1.2, -(p?.y ?? 0));
      },
    };
  }

  /** Screen-space projection for HUD overlays (CSS pixels). */
  project(x: number, y: number, h: number, out: { x: number; y: number; visible: boolean }): void {
    const v = this.tmpV.set(x, h, -y).project(this.rig.camera);
    out.x = (v.x * 0.5 + 0.5) * this.width;
    out.y = (-v.y * 0.5 + 0.5) * this.height;
    out.visible = v.z < 1 && out.x > -40 && out.x < this.width + 40 && out.y > -40 && out.y < this.height + 40;
  }

  frame(dt: number, alpha: number, events: SimEvent[], ui: FrameUi): void {
    const w = this.world;
    if (!w || !this.arena || !this.vfx) return;
    this.renderer.info.reset();
    this.time += dt;
    this.vfx.reduceFlashes = ui.reduceFlashes;
    this.rig.shakeScale = ui.shakeScale;
    for (const e of events) this.vfx.handle(e, w, this.localId, this.hooks);

    // Characters.
    for (const p of w.players) {
      const c = this.chars[p.id]!;
      c.setWeapon(p.weapon);
      const x = p.prevX + (p.x - p.prevX) * alpha;
      const y = p.prevY + (p.y - p.prevY) * alpha;
      const ch = CHARACTERS[p.character];
      c.update(
        dt,
        {
          x,
          y,
          vx: p.vx + p.kx,
          vy: p.vy + p.ky,
          aim: p.aim,
          alive: p.alive,
          dashing: p.dashTimer > 0,
          threat: p.threat,
          overdrive: p.overdriveTimer > 0,
          shield: !!ch.aegis && p.abilityTimer > 0,
          invuln: p.invuln > 0,
          charge: p.charge >= 0 && WEAPONS[p.weapon].charge ? Math.min(1, p.charge / WEAPONS[p.weapon].charge!.time) : 0,
          hidden: false,
        },
        this.time,
        ui.reduceFlashes,
      );
    }

    // Arena objects + local extraction ring.
    const me = w.players[this.localId];
    this.arena.localExtract.pad = me && me.extractPad >= 0 ? me.extractPad : -1;
    this.arena.localExtract.progress = me && me.extractPad >= 0 ? Math.min(1, me.extractProgress / (w.finalCall ? w.cfg.match.finalCallExtractionTime : w.cfg.match.extractionTime)) : 0;
    this.arena.update(w, dt, ui.reduceFlashes);
    this.vfx.update(dt, w, alpha, this.localId);
    const mx = me ? me.prevX + (me.x - me.prevX) * alpha : 0;
    const my = me ? me.prevY + (me.y - me.prevY) * alpha : 0;
    this.vfx.updateAim(me, ui.aiming, ui.firing, mx, my, ui.autoTarget);

    // Camera follows you, or spectates your eliminator / a live player.
    let focus = me && me.alive ? me : w.players[this.focusId];
    if (!focus || !focus.alive) focus = me ?? w.players[0];
    if (focus) {
      const fx = focus.prevX + (focus.x - focus.prevX) * alpha;
      const fy = focus.prevY + (focus.y - focus.prevY) * alpha;
      const isMe = focus === me;
      this.rig.update(dt, {
        x: fx,
        y: fy,
        vx: focus.vx,
        vy: focus.vy,
        aimX: isMe ? ui.aimX : 0,
        aimY: isMe ? ui.aimY : 0,
        aiming: isMe && ui.aiming,
        overdrive: focus.overdriveTimer > 0,
        dashing: focus.dashTimer > 0,
      });
      // Keep the shadow frustum centred on the action.
      this.sun.position.set(fx - 12, 30, -fy + 14);
      this.sun.target.position.set(fx, 0, -fy);
    }

    // See-through cutout around the local player.
    if (me && me.alive) {
      const v = this.tmpV.set(mx, 1.0, -my).project(this.rig.camera);
      const bw = this.width * this.pixelRatio;
      const bh = this.height * this.pixelRatio;
      cutout.uCut.value.set((v.x * 0.5 + 0.5) * bw, (v.y * 0.5 + 0.5) * bh, v.z * 0.5 + 0.5 - 0.002);
      cutout.uCutRadius.value = bh * 0.1;
    } else {
      cutout.uCutRadius.value = 0;
    }

    const odTarget = me && me.overdriveTimer > 0 ? 1 : 0;
    this.odVisual += (odTarget - this.odVisual) * Math.min(1, dt * 6);
    if (this.post) this.post.render(dt, this.time, this.odVisual, ui.reduceFlashes);
    else this.renderer.render(this.scene, this.rig.camera);
    this.adaptResolution(dt);
  }

  setBeacon(at: { x: number; y: number } | null): void {
    if (this.arena) this.arena.beaconAt = at;
  }

  /** Renders a frame without a world (menu backdrop). */
  renderIdle(): void {
    if (this.post) this.post.render(1 / 60, this.time, 0, false);
    else this.renderer.render(this.scene, this.rig.camera);
  }

  private adaptResolution(dt: number): void {
    this.frameEma += (dt - this.frameEma) * 0.05;
    const target = this.targetFrameTime;
    if (this.frameEma > target * 1.2) {
      this.slowFor += dt;
      this.fastFor = 0;
    } else if (this.frameEma < target * 0.8) {
      this.fastFor += dt;
      this.slowFor = 0;
    } else {
      this.slowFor = 0;
      this.fastFor = 0;
    }
    if (this.slowFor > 1.5 && this.scale > this.quality.minRenderScale + 0.01) {
      this.scale = Math.max(this.quality.minRenderScale, this.scale - 0.1);
      this.slowFor = 0;
      this.resize(this.width, this.height);
    } else if (this.fastFor > 4 && this.scale < this.quality.renderScale - 0.01) {
      this.scale = Math.min(this.quality.renderScale, this.scale + 0.05);
      this.fastFor = 0;
      this.resize(this.width, this.height);
    }
  }

  get stats(): { calls: number; triangles: number; particles: number; scale: number } {
    const info = this.renderer.info.render;
    return { calls: info.calls, triangles: info.triangles, particles: (this.vfx?.sparks.count ?? 0) + (this.vfx?.smoke.count ?? 0), scale: this.scale };
  }
}
