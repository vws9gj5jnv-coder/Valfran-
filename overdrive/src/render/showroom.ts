/**
 * Menu backdrop: the selected agent idling on a lit platform with a slow,
 * discreet animated environment (brief §21). Shares the game's WebGL context.
 */
import * as THREE from 'three';
import type { CharacterId } from '../config/characters';
import type { WeaponId } from '../config/weapons';
import { CharacterView } from './character';
import { additive, PALETTE } from './materials';
import { getTextures } from './textures';

export class Showroom {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.1, 100);
  private char: CharacterView | null = null;
  private charId: CharacterId | null = null;
  private readonly ring: THREE.Mesh;
  private readonly sweep: THREE.Mesh;
  private readonly dust: THREE.Points;
  private time = 0;
  private aim = -Math.PI / 2;
  /** Horizontal framing offset (character sits right of the menu panel). */
  offset = 0.75;

  constructor() {
    const tx = getTextures();
    this.scene.background = new THREE.Color(0x0d0f13);
    this.scene.fog = new THREE.Fog(0x0d0f13, 9, 22);
    this.scene.add(new THREE.HemisphereLight(0x9fb4cc, 0x101216, 1.1));
    const key = new THREE.DirectionalLight(0xfff0dc, 2.6);
    key.position.set(-3, 6, 5);
    const rim = new THREE.DirectionalLight(PALETTE.orange, 2.2);
    rim.position.set(4, 3, -4);
    const fill = new THREE.DirectionalLight(PALETTE.blue, 0.9);
    fill.position.set(-5, 2, -3);
    this.scene.add(key, rim, fill);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(14, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 0.35, metalness: 0.6, map: tx.grate }));
    (floor.material as THREE.MeshStandardMaterial).map = tx.grate.clone();
    (floor.material as THREE.MeshStandardMaterial).map!.repeat.set(10, 10);
    (floor.material as THREE.MeshStandardMaterial).map!.needsUpdate = true;
    this.scene.add(floor);
    const plat = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.4, 0.18, 48), new THREE.MeshStandardMaterial({ color: 0x23282f, roughness: 0.4, metalness: 0.8 }));
    plat.position.y = 0.09;
    this.scene.add(plat);
    this.ring = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2).rotateX(-Math.PI / 2), additive(tx.ring, PALETTE.orange, 0.7));
    this.ring.position.y = 0.19;
    this.scene.add(this.ring);
    this.sweep = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 3.2, 40, 1, true), additive(tx.beam, PALETTE.orange, 0.12));
    this.sweep.position.y = 1.6;
    this.scene.add(this.sweep);
    // Floating dust motes.
    const n = 160;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 12;
      pos[i * 3 + 1] = Math.random() * 5;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 8 - 2;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.dust = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffc89a, size: 0.035, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.scene.add(this.dust);
  }

  setEnvironment(env: THREE.Texture): void {
    this.scene.environment = env;
    this.scene.environmentIntensity = 0.7;
  }

  setCharacter(id: CharacterId, weapon: WeaponId): void {
    if (this.charId !== id) {
      if (this.char) {
        this.scene.remove(this.char.root);
        this.char.dispose();
      }
      this.char = new CharacterView(id, true, 'high');
      this.char.ring.visible = false;
      this.charId = id;
      this.scene.add(this.char.root);
      this.char.onSpawn();
    }
    this.char!.setWeapon(weapon);
  }

  resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  render(renderer: THREE.WebGLRenderer, dt: number): void {
    this.time += dt;
    const t = this.time;
    this.aim += dt * 0.35;
    const aspect = this.camera.aspect;
    const off = aspect > 1.3 ? this.offset : 0;
    this.camera.position.set(-off + Math.sin(t * 0.15) * 0.25, 1.75, 7.4);
    this.camera.lookAt(-off, 0.72, 0);
    if (this.char) {
      this.char.root.position.set(0, 0.18, 0);
      this.char.update(
        dt,
        { x: 0, y: 0, vx: 0, vy: 0, aim: this.aim, alive: true, dashing: false, threat: 0, overdrive: false, shield: false, invuln: false, charge: 0.4 + 0.4 * Math.sin(t * 2), hidden: false },
        t,
        false,
      );
      this.char.root.position.y = 0.18;
    }
    this.ring.rotation.y = t * 0.3;
    (this.sweep.material as THREE.MeshBasicMaterial).opacity = 0.08 + 0.05 * Math.sin(t * 1.5);
    this.dust.rotation.y = t * 0.02;
    const prevTone = renderer.toneMappingExposure;
    renderer.toneMappingExposure = 1.15;
    renderer.setRenderTarget(null);
    renderer.render(this.scene, this.camera);
    renderer.toneMappingExposure = prevTone;
  }
}
