/**
 * Post-processing chain (Standard and above):
 *   RenderPass → (UnrealBloom, High/Ultra) → Grade/Overdrive pass → OutputPass
 * The grade pass does a light filmic split-tone, vignette, and the OVERDRIVE
 * signature (radial chromatic aberration + subtle barrel distortion pulse).
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uOverdrive: { value: 0 },
    uPulse: { value: 0 },
    uVignette: { value: 0.26 },
    uAspect: { value: 1.78 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime; uniform float uOverdrive; uniform float uPulse; uniform float uVignette; uniform float uAspect;
    varying vec2 vUv;
    void main(){
      vec2 c = vUv - 0.5;
      float r2 = dot(c * vec2(uAspect, 1.0), c * vec2(uAspect, 1.0));
      // Activation pulse: brief barrel push, then a constant mild aberration while active.
      vec2 uv = vUv + c * (uPulse * 0.035 * (1.0 - r2));
      float ca = uOverdrive * 0.0032 * (0.2 + r2 * 2.0);
      vec3 col;
      col.r = texture2D(tDiffuse, uv + c * ca).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - c * ca).b;
      // Split-tone: cool shadows, warm highlights.
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      col += vec3(-0.004, 0.002, 0.012) * (1.0 - l);
      col *= mix(vec3(1.0), vec3(1.05, 1.0, 0.95), clamp(l, 0.0, 1.0));
      // Overdrive edge heat.
      // Heat stays on the screen edges so the centre of the fight keeps full contrast.
      float edge = smoothstep(0.32, 0.8, r2);
      col += vec3(1.0, 0.38, 0.0) * edge * uOverdrive * (0.07 + 0.025 * sin(uTime * 9.0));
      col *= 1.0 - uVignette * smoothstep(0.12, 0.75, r2);
      gl_FragColor = vec4(col, 1.0);
    }`,
};

export class PostFX {
  readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass | null;
  private readonly grade: ShaderPass;
  private pulse = 0;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, bloom: boolean) {
    const size = renderer.getSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 0 });
    this.composer = new EffectComposer(renderer, rt);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = bloom ? new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.75, 0.5, 0.82) : null;
    if (this.bloom) this.composer.addPass(this.bloom);
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());
  }

  setSize(w: number, h: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(w, h);
    if (this.bloom) this.bloom.resolution.set((w * pixelRatio) / 2, (h * pixelRatio) / 2);
    this.grade.uniforms.uAspect!.value = w / Math.max(1, h);
  }

  triggerPulse(): void {
    this.pulse = 1;
  }

  render(dt: number, time: number, overdrive: number, reduceFlashes: boolean): void {
    this.pulse = Math.max(0, this.pulse - dt * 3.5);
    const u = this.grade.uniforms;
    u.uTime!.value = time;
    u.uOverdrive!.value = reduceFlashes ? overdrive * 0.4 : overdrive;
    u.uPulse!.value = reduceFlashes ? 0 : this.pulse;
    this.composer.render(dt);
  }

  dispose(): void {
    this.composer.dispose();
  }
}
