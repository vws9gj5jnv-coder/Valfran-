/**
 * One playable session (match, training or tutorial): fixed-timestep
 * simulation (60 Hz) decoupled from rendering, render interpolation,
 * frame cap, pause, spectate-on-death and end-of-match hand-off.
 */
import { createMatch, type MatchBundle } from '../game/matchSetup';
import type { GameRenderer } from '../render/renderer';
import type { InputController } from '../input/controller';
import { Hud } from '../ui/hud';
import { Feedback } from './feedback';
import { settings } from '../services/settings';
import type { InputCmd, SimEvent } from '../sim/types';
import type { MatchResult } from '../sim/results';
import type { BotProfileId } from '../ai/profiles';
import { audio } from '../audio/engine';
import * as THREE from 'three';

export type SessionMode = 'match' | 'training' | 'tutorial';

export interface SessionHooks {
  onEnd?: (result: MatchResult, perf: PerfSummary) => void;
  onPause?: () => void;
  /** Tutorial / training scripting. */
  onTick?: (s: Session) => void;
  onEvent?: (e: SimEvent, s: Session) => void;
}

export interface PerfSummary {
  fpsAvg: number;
  fpsP5: number;
  renderScale: number;
}

export class Session {
  readonly mode: SessionMode;
  readonly bundle: MatchBundle;
  readonly hud: Hud;
  private readonly renderer: GameRenderer;
  private readonly input: InputController;
  private readonly feedback: Feedback;
  private readonly hooks: SessionHooks;
  private readonly inputs: (InputCmd | undefined)[] = [];
  private readonly frameEvents: SimEvent[] = [];
  private raf = 0;
  private last = 0;
  private acc = 0;
  private capAcc = 0;
  paused = false;
  private ended = false;
  private endTimer = 0;
  private disposed = false;
  private frameTimes: number[] = [];
  /** Freeze bots (tutorial). */
  botsEnabled = true;

  constructor(renderer: GameRenderer, input: InputController, uiLayer: HTMLElement, mode: SessionMode, seed: number, hooks: SessionHooks = {}) {
    this.mode = mode;
    this.renderer = renderer;
    this.input = input;
    this.hooks = hooks;
    const s = settings.value;
    const profiles: BotProfileId[] | undefined = mode === 'tutorial' ? ['dummy'] : mode === 'training' ? ['rookie', 'opportunist', 'rookie', 'defensive', 'rookie'] : undefined;
    this.bundle = createMatch({
      seed,
      difficulty: mode === 'match' ? s.difficulty : 'easy',
      players: mode === 'tutorial' ? 2 : mode === 'training' ? 6 : 12,
      human: { name: s.playerName || 'PLAYER', character: s.character, weapon: s.weapon },
      sandbox: mode !== 'match',
      profiles,
    });
    const w = this.bundle.world;
    if (mode === 'training') w.extractionOnline = true;
    this.hud = new Hud(uiLayer);
    this.hud.training = mode !== 'match';
    this.hud.attach(w, this.bundle.humanId);
    this.hud.setTouch(input.touchMode);
    this.hud.pauseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.hooks.onPause?.();
    });
    this.feedback = new Feedback(this.bundle.humanId);
    renderer.attach(w, this.bundle.humanId);
    input.setAbilityIcon(s.character);
    input.enabled = true;
    input.screenToSim = (x, y) => this.screenToSim(x, y);
  }

  get world() {
    return this.bundle.world;
  }

  get me() {
    return this.bundle.world.players[this.bundle.humanId]!;
  }

  start(): void {
    this.last = performance.now();
    audio.musicStart();
    const loop = (now: number) => {
      if (this.disposed) return;
      this.raf = requestAnimationFrame(loop);
      this.frame(now);
    };
    this.raf = requestAnimationFrame(loop);
  }

  pause(): void {
    this.paused = true;
    this.input.enabled = false;
  }

  resume(): void {
    this.paused = false;
    this.input.enabled = true;
    this.last = performance.now();
  }

  private screenToSim(x: number, y: number): { x: number; y: number } | null {
    const cam = this.renderer.rig.camera;
    const rect = this.renderer.renderer.domElement.getBoundingClientRect();
    const nx = ((x - rect.left) / rect.width) * 2 - 1;
    const ny = -((y - rect.top) / rect.height) * 2 + 1;
    // Ray vs plane y = 1.1 (weapon height) for accurate mouse aim.
    const o = cam.position;
    const v = this.tmpDir.set(nx, ny, 0.5).unproject(cam).sub(o).normalize();
    if (Math.abs(v.y) < 1e-4) return null;
    const k = (1.1 - o.y) / v.y;
    if (k < 0) return null;
    return { x: o.x + v.x * k, y: -(o.z + v.z * k) };
  }
  private readonly tmpDir = new THREE.Vector3();

  private frame(now: number): void {
    let dt = (now - this.last) / 1000;
    this.last = now;
    if (dt > 0.1) dt = 0.1;
    if (dt <= 0) return;
    // Frame cap (battery / thermal saver): skip frames above the cap.
    const cap = settings.value.fpsCap;
    this.capAcc += dt;
    if (this.capAcc < 1 / cap - 0.002) return;
    const frameDt = this.capAcc;
    this.capAcc = 0;
    this.frameTimes.push(frameDt);
    if (this.frameTimes.length > 3600) this.frameTimes.shift();

    const w = this.bundle.world;
    const me = this.me;
    if (!this.paused) {
      this.acc += frameDt;
      let steps = 0;
      while (this.acc >= w.dt && steps < 6) {
        this.input.pollGamepad();
        const cmd = this.input.sample(w, me);
        if (this.botsEnabled) this.bundle.bots.fillInputs(this.inputs);
        this.inputs[this.bundle.humanId] = cmd;
        w.step(this.inputs);
        this.bundle.bots.afterStep();
        for (const e of w.events) this.frameEvents.push(e);
        this.hooks.onTick?.(this);
        this.acc -= w.dt;
        steps++;
      }
      if (steps === 6) this.acc = 0;
    }
    const alpha = this.paused ? 1 : Math.min(1, this.acc / w.dt);

    for (const e of this.frameEvents) {
      this.hud.noteKill(e);
      this.hud.handle(e, w);
      this.feedback.handle(e, w);
      this.hooks.onEvent?.(e, this);
    }
    // Spectate the eliminator while respawning.
    this.renderer.focusId = me.alive ? me.id : this.hud.killerId();
    // Camera intro / outro.
    if (w.phase === 'intro') this.renderer.rig.intro = 1 - w.introLeft / w.cfg.match.introDuration;
    else this.renderer.rig.intro = Math.min(1, this.renderer.rig.intro + frameDt * 2);
    if (w.phase === 'ended') this.renderer.rig.outro = Math.min(1, this.renderer.rig.outro + frameDt * 0.6);

    const ui = this.input.ui;
    this.renderer.frame(frameDt, alpha, this.frameEvents, {
      aiming: ui.aiming,
      firing: ui.firing,
      aimX: ui.aimX,
      aimY: ui.aimY,
      autoTarget: ui.autoTarget,
      reduceFlashes: settings.value.reduceFlashes,
      shakeScale: settings.value.cameraShake,
    });
    this.frameEvents.length = 0;
    this.hud.update(frameDt, this.renderer, this.renderer.stats, alpha);
    this.input.updateVisuals(w, me);
    this.feedback.update(w);

    if (w.phase === 'ended' && !this.ended) {
      this.endTimer += frameDt;
      if (this.endTimer > 2.6 && w.result) {
        this.ended = true;
        this.input.enabled = false;
        this.hooks.onEnd?.(w.result, this.perf());
      }
    }
  }

  /** Dev tool (?debug): simulate ahead without rendering; the human idles. */
  fastForward(seconds: number): void {
    const w = this.bundle.world;
    const n = Math.round(seconds / w.dt);
    for (let i = 0; i < n && w.phase !== 'ended'; i++) {
      this.bundle.bots.fillInputs(this.inputs);
      this.inputs[this.bundle.humanId] = undefined;
      w.step(this.inputs);
      this.bundle.bots.afterStep();
    }
  }

  perf(): PerfSummary {
    const ft = this.frameTimes.slice().sort((a, b) => a - b);
    const avg = ft.length ? ft.reduce((s, v) => s + v, 0) / ft.length : 1 / 60;
    const p95 = ft.length ? ft[Math.floor(ft.length * 0.95)]! : avg;
    return { fpsAvg: 1 / avg, fpsP5: 1 / p95, renderScale: this.renderer.renderScale };
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    audio.stopLoop('rail');
    this.hud.dispose();
    this.renderer.detach();
    this.input.screenToSim = null;
  }
}
