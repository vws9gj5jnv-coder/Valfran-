/**
 * Isometric-ish follow camera: smooth critically-damped follow with
 * look-ahead toward aim / velocity, speed-adaptive zoom, trauma shake,
 * recoil kicks, and intro / outro moves. All effects scale with the
 * accessibility "camera shake" setting and never move the aim reference
 * (the player stays inside a comfortable central zone).
 */
import * as THREE from 'three';
import { clamp, damp, smoothstep } from '../core/math';

const PITCH = (57 * Math.PI) / 180;
const BASE_DIST = 19;

export interface CameraFocus {
  x: number;
  y: number;
  vx: number;
  vy: number;
  aimX: number;
  aimY: number;
  aiming: boolean;
  overdrive: boolean;
  dashing: boolean;
}

export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  private fx = 0;
  private fy = 0;
  private lookX = 0;
  private lookY = 0;
  private zoom = 1;
  private trauma = 0;
  private kickX = 0;
  private kickY = 0;
  private t = 0;
  private aspectDist = 1;
  shakeScale = 1;
  /** 0..1 intro progress (1 = gameplay framing). */
  intro = 1;
  /** 0..1 outro progress. */
  outro = 0;

  constructor() {
    this.camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 160);
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    // Keep enough horizontal view on narrow screens (tablets / 4:3).
    this.aspectDist = clamp(1.9 / aspect, 1, 1.5);
    this.camera.updateProjectionMatrix();
  }

  snap(x: number, y: number): void {
    this.fx = x;
    this.fy = y;
    this.lookX = 0;
    this.lookY = 0;
  }

  addTrauma(a: number): void {
    this.trauma = Math.min(1, this.trauma + a);
  }

  kick(dx: number, dy: number, strength: number): void {
    this.kickX += dx * strength;
    this.kickY += dy * strength;
  }

  update(dt: number, f: CameraFocus): void {
    this.t += dt;
    // Look-ahead: aim direction while aiming, otherwise velocity.
    const ax = f.aiming ? f.aimX * 2.4 : f.vx * 0.3;
    const ay = f.aiming ? f.aimY * 2.4 : f.vy * 0.3;
    this.lookX = damp(this.lookX, ax, 4.5, dt);
    this.lookY = damp(this.lookY, ay, 4.5, dt);
    this.fx = damp(this.fx, f.x, 9, dt);
    this.fy = damp(this.fy, f.y, 9, dt);
    const speed = Math.hypot(f.vx, f.vy);
    const zt = 1 + clamp(speed / 6, 0, 1.4) * 0.035 + (f.overdrive ? 0.08 : 0) + (f.dashing ? 0.02 : 0);
    this.zoom = damp(this.zoom, zt, 2.5, dt);
    this.trauma = Math.max(0, this.trauma - dt * 1.7);
    this.kickX = damp(this.kickX, 0, 14, dt);
    this.kickY = damp(this.kickY, 0, 14, dt);

    const introK = smoothstep(0, 1, this.intro);
    const outroK = smoothstep(0, 1, this.outro);
    const dist = BASE_DIST * this.zoom * this.aspectDist * (1 + (1 - introK) * 0.9 + outroK * 0.35);
    const pitch = PITCH + (1 - introK) * 0.25;
    const cx = this.fx + this.lookX + this.kickX;
    const cy = this.fy + this.lookY + this.kickY;
    const sh = this.trauma * this.trauma * this.shakeScale;
    const ox = sh * 0.45 * (Math.sin(this.t * 37.1) + Math.sin(this.t * 23.3) * 0.5);
    const oy = sh * 0.45 * (Math.sin(this.t * 31.7 + 1.3) + Math.sin(this.t * 19.1) * 0.5);
    const orbit = (1 - introK) * 0.6 + outroK * this.t * 0.05;
    const horiz = Math.cos(pitch) * dist;
    this.camera.position.set(cx + Math.sin(orbit) * horiz + ox, Math.sin(pitch) * dist, -cy + Math.cos(orbit) * horiz + oy);
    this.camera.lookAt(cx + ox * 0.5, 0.6, -cy + oy * 0.5);
    if (sh > 0) this.camera.rotateZ(sh * 0.012 * Math.sin(this.t * 41));
  }
}
