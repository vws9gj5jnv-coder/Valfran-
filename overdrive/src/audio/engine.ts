/**
 * Audio engine: lazily unlocked on the first user gesture (mobile autoplay
 * policies), independent buses for SFX / music / announcer stingers, simple
 * 2D spatialisation (distance attenuation + stereo pan relative to the
 * listener), voice limiting per sound, and suspension when hidden.
 */
import { settings, type Settings } from '../services/settings';
import { Music } from './music';
import { renderAll, SFX, type SfxId } from './sfx';

export interface PlayOpts {
  x?: number;
  y?: number;
  volume?: number;
  rate?: number;
  /** Route to the announcer bus. */
  voice?: boolean;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxBus!: GainNode;
  private musicBus!: GainNode;
  private voiceBus!: GainNode;
  private buffers = new Map<SfxId, AudioBuffer>();
  private active = new Map<SfxId, { src: AudioBufferSourceNode; t: number }[]>();
  private music: Music | null = null;
  private listenerX = 0;
  private listenerY = 0;
  private ready = false;
  private loops = new Map<string, { src: AudioBufferSourceNode; gain: GainNode }>();

  constructor() {
    settings.subscribe((s) => this.applyVolumes(s));
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) void this.ctx.suspend();
      else void this.ctx.resume();
    });
  }

  get unlocked(): boolean {
    return this.ready;
  }

  /** Must be called from a user gesture handler. */
  async unlock(): Promise<void> {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') await this.ctx.resume().catch(() => undefined);
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) {
      console.warn('[audio] Web Audio not supported: running silent');
      return;
    }
    this.ctx = new AC({ latencyHint: 'interactive' });
    const ctx = this.ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 10;
    comp.ratio.value = 4;
    comp.attack.value = 0.003;
    comp.release.value = 0.2;
    this.master = ctx.createGain();
    this.sfxBus = ctx.createGain();
    this.musicBus = ctx.createGain();
    this.voiceBus = ctx.createGain();
    this.sfxBus.connect(this.master);
    this.musicBus.connect(this.master);
    this.voiceBus.connect(this.master);
    this.master.connect(comp).connect(ctx.destination);
    this.applyVolumes(settings.value);
    this.music = new Music(ctx, this.musicBus);
    try {
      this.buffers = await renderAll(ctx.sampleRate);
      this.ready = true;
    } catch (err) {
      console.error('[audio] SFX rendering failed', err);
    }
  }

  private applyVolumes(s: Settings): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(s.masterVolume, t, 0.05);
    this.sfxBus.gain.setTargetAtTime(s.sfxVolume, t, 0.05);
    this.musicBus.gain.setTargetAtTime(s.musicVolume * 0.55, t, 0.05);
    this.voiceBus.gain.setTargetAtTime(s.voiceVolume, t, 0.05);
  }

  setListener(x: number, y: number): void {
    this.listenerX = x;
    this.listenerY = y;
  }

  play(id: SfxId, o: PlayOpts = {}): void {
    const ctx = this.ctx;
    if (!ctx || !this.ready) return;
    const buf = this.buffers.get(id);
    if (!buf) return;
    const def = SFX[id];
    let vol = def.gain * (o.volume ?? 1);
    let pan = 0;
    if (o.x !== undefined && o.y !== undefined) {
      const dx = o.x - this.listenerX;
      const dy = o.y - this.listenerY;
      const d = Math.hypot(dx, dy);
      vol *= 1 / (1 + (d / 9) * (d / 9));
      if (vol < 0.01) return;
      pan = Math.max(-0.85, Math.min(0.85, dx / 14));
    }
    // Voice limiting: steal the oldest instance of this sound.
    const list = this.active.get(id) ?? [];
    const now = ctx.currentTime;
    for (let i = list.length - 1; i >= 0; i--) if (now - list[i]!.t > buf.duration) list.splice(i, 1);
    if (list.length >= def.poly) {
      const old = list.shift();
      try {
        old?.src.stop();
      } catch {
        /* already stopped */
      }
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = (o.rate ?? 1) * (0.97 + Math.random() * 0.06);
    const g = ctx.createGain();
    g.gain.value = vol;
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    src.connect(g).connect(p).connect(o.voice ? this.voiceBus : this.sfxBus);
    src.start();
    list.push({ src, t: now });
    this.active.set(id, list);
  }

  /** Starts a sound that can be stopped early (e.g. rail charge). */
  startLoop(key: string, id: SfxId, o: PlayOpts = {}): void {
    const ctx = this.ctx;
    if (!ctx || !this.ready) return;
    this.stopLoop(key);
    const buf = this.buffers.get(id);
    if (!buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = o.rate ?? 1;
    const gain = ctx.createGain();
    gain.gain.value = SFX[id].gain * (o.volume ?? 1);
    src.connect(gain).connect(this.sfxBus);
    src.start();
    this.loops.set(key, { src, gain });
  }

  stopLoop(key: string): void {
    const l = this.loops.get(key);
    if (!l || !this.ctx) return;
    l.gain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.02);
    try {
      l.src.stop(this.ctx.currentTime + 0.08);
    } catch {
      /* already stopped */
    }
    this.loops.delete(key);
  }

  musicStart(): void {
    this.music?.start();
  }

  musicStop(): void {
    this.music?.stop();
  }

  musicIntensity(level: number): void {
    this.music?.setIntensity(level);
  }
}

export const audio = new AudioEngine();
