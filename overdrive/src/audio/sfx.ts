/**
 * Original procedural sound design. Each recipe draws into an
 * OfflineAudioContext once at startup; gameplay only plays the resulting
 * AudioBuffers (cheap, no per-shot synthesis graph).
 *
 * Identity: electronic percussion, industrial metal, deep bass, clean
 * transients, electric energy (brief §20). Every weapon has a distinct
 * spectral signature so it can be identified by ear.
 */

export type SfxId =
  | 'vortex'
  | 'shock'
  | 'railCharge'
  | 'rail'
  | 'railPerfect'
  | 'hitTick'
  | 'critTick'
  | 'hurt'
  | 'block'
  | 'dash'
  | 'dashReady'
  | 'perfectDodge'
  | 'kill'
  | 'death'
  | 'explosion'
  | 'crate'
  | 'odReady'
  | 'odStart'
  | 'odEnd'
  | 'threatUp'
  | 'extractTick'
  | 'extractDone'
  | 'padOpen'
  | 'pickup'
  | 'core'
  | 'alarm'
  | 'hazardWarn'
  | 'zap'
  | 'door'
  | 'overheat'
  | 'beep'
  | 'go'
  | 'uiClick'
  | 'uiBack'
  | 'uiConfirm'
  | 'fuse'
  | 'respawn'
  | 'repulse'
  | 'aegis'
  | 'surge'
  | 'swap';

type Recipe = (ctx: OfflineAudioContext, out: AudioNode) => void;

interface Def {
  dur: number;
  recipe: Recipe;
  /** Voices allowed simultaneously. */
  poly: number;
  gain: number;
}

// ------------------------------------------------------------------ building blocks
let noiseBuf: AudioBuffer | null = null;
function noise(ctx: BaseAudioContext): AudioBuffer {
  if (noiseBuf && noiseBuf.sampleRate === ctx.sampleRate) return noiseBuf;
  const len = ctx.sampleRate * 2;
  const b = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = b.getChannelData(0);
  let seed = 1234567;
  for (let i = 0; i < len; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    d[i] = (seed / 0x7fffffff) * 2 - 1;
  }
  noiseBuf = b;
  return b;
}

function env(ctx: BaseAudioContext, t0: number, a: number, peak: number, decay: number, out: AudioNode, curve = 'exp'): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(peak, t0 + a);
  if (curve === 'exp') g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + decay);
  else g.gain.linearRampToValueAtTime(0.0001, t0 + a + decay);
  g.connect(out);
  return g;
}

function osc(ctx: BaseAudioContext, type: OscillatorType, f0: number, f1: number, t0: number, dur: number, dest: AudioNode, glide = 'exp'): OscillatorNode {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t0);
  if (f1 !== f0) {
    if (glide === 'exp') o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
    else o.frequency.linearRampToValueAtTime(f1, t0 + dur);
  }
  o.connect(dest);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
  return o;
}

function noiseSrc(ctx: BaseAudioContext, t0: number, dur: number, dest: AudioNode): AudioBufferSourceNode {
  const s = ctx.createBufferSource();
  s.buffer = noise(ctx);
  s.connect(dest);
  s.start(t0, Math.random() * 1.5);
  s.stop(t0 + dur + 0.05);
  return s;
}

function filter(ctx: BaseAudioContext, type: BiquadFilterType, f: number, q: number, dest: AudioNode, f1?: number, t0 = 0, dur = 0): BiquadFilterNode {
  const b = ctx.createBiquadFilter();
  b.type = type;
  b.frequency.setValueAtTime(f, t0);
  if (f1 !== undefined) b.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
  b.Q.value = q;
  b.connect(dest);
  return b;
}

function shaper(ctx: BaseAudioContext, amount: number, dest: AudioNode): WaveShaperNode {
  const ws = ctx.createWaveShaper();
  const n = 1024;
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    c[i] = ((1 + amount) * x) / (1 + amount * Math.abs(x));
  }
  ws.curve = c;
  ws.connect(dest);
  return ws;
}

/** Sub "thump" — pitch-dropping sine. */
function thump(ctx: BaseAudioContext, t: number, f0: number, f1: number, dur: number, peak: number, out: AudioNode): void {
  osc(ctx, 'sine', f0, f1, t, dur, env(ctx, t, 0.002, peak, dur, out));
}

/** FM metallic ping. */
function bell(ctx: BaseAudioContext, t: number, f: number, ratio: number, index: number, dur: number, peak: number, out: AudioNode): void {
  const car = ctx.createOscillator();
  const mod = ctx.createOscillator();
  const modGain = ctx.createGain();
  car.frequency.value = f;
  mod.frequency.value = f * ratio;
  modGain.gain.setValueAtTime(f * index, t);
  modGain.gain.exponentialRampToValueAtTime(1, t + dur);
  mod.connect(modGain);
  modGain.connect(car.frequency);
  car.connect(env(ctx, t, 0.002, peak, dur, out));
  car.start(t);
  mod.start(t);
  car.stop(t + dur + 0.05);
  mod.stop(t + dur + 0.05);
}

function chord(ctx: BaseAudioContext, t: number, freqs: number[], dur: number, peak: number, out: AudioNode, type: OscillatorType = 'sawtooth', cutoff = 3000): void {
  const lp = filter(ctx, 'lowpass', cutoff, 1, out, 400, t, dur);
  const g = env(ctx, t, 0.005, peak, dur, lp);
  for (const f of freqs) {
    osc(ctx, type, f, f, t, dur, g);
    osc(ctx, type, f * 1.006, f * 1.006, t, dur, g);
  }
}

// ------------------------------------------------------------------ recipes
export const SFX: Record<SfxId, Def> = {
  vortex: {
    dur: 0.18,
    poly: 6,
    gain: 0.5,
    recipe: (c, o) => {
      noiseSrc(c, 0, 0.06, filter(c, 'bandpass', 2600, 1.2, env(c, 0, 0.001, 0.9, 0.06, o)));
      osc(c, 'square', 1100, 260, 0, 0.05, filter(c, 'lowpass', 3500, 0.7, env(c, 0, 0.001, 0.35, 0.05, o)));
      thump(c, 0, 160, 60, 0.08, 0.7, o);
    },
  },
  shock: {
    dur: 0.5,
    poly: 3,
    gain: 0.75,
    recipe: (c, o) => {
      const ws = shaper(c, 6, o);
      noiseSrc(c, 0, 0.3, filter(c, 'lowpass', 2400, 0.8, env(c, 0, 0.002, 1, 0.28, ws), 300, 0, 0.3));
      thump(c, 0, 110, 38, 0.3, 1, o);
      for (let i = 0; i < 5; i++) noiseSrc(c, 0.02 + i * 0.03, 0.012, filter(c, 'highpass', 5000, 1, env(c, 0.02 + i * 0.03, 0.001, 0.4, 0.015, o)));
      osc(c, 'sawtooth', 220, 50, 0, 0.12, filter(c, 'lowpass', 900, 2, env(c, 0, 0.001, 0.4, 0.12, o)));
    },
  },
  railCharge: {
    dur: 0.85,
    poly: 2,
    gain: 0.32,
    recipe: (c, o) => {
      const g = env(c, 0, 0.05, 0.6, 0.8, o, 'lin');
      const trem = c.createGain();
      trem.connect(g);
      const lfo = c.createOscillator();
      const lfoG = c.createGain();
      lfo.frequency.setValueAtTime(8, 0);
      lfo.frequency.linearRampToValueAtTime(28, 0.8);
      lfoG.gain.value = 0.4;
      lfo.connect(lfoG);
      lfoG.connect(trem.gain);
      lfo.start(0);
      lfo.stop(0.85);
      osc(c, 'sine', 260, 1400, 0, 0.8, trem);
      osc(c, 'triangle', 520, 2800, 0, 0.8, filter(c, 'lowpass', 2000, 1, trem));
    },
  },
  rail: {
    dur: 0.8,
    poly: 3,
    gain: 0.7,
    recipe: (c, o) => {
      noiseSrc(c, 0, 0.03, filter(c, 'highpass', 3000, 0.7, env(c, 0, 0.001, 1, 0.03, o)));
      osc(c, 'sawtooth', 2600, 180, 0, 0.18, filter(c, 'lowpass', 6000, 1, env(c, 0, 0.001, 0.5, 0.18, o)));
      bell(c, 0, 900, 1.41, 4, 0.7, 0.3, o);
      thump(c, 0, 90, 40, 0.25, 0.9, o);
    },
  },
  railPerfect: {
    dur: 0.9,
    poly: 2,
    gain: 0.75,
    recipe: (c, o) => {
      SFX.rail.recipe(c, o);
      bell(c, 0.01, 1800, 2, 2, 0.8, 0.35, o);
      bell(c, 0.05, 2700, 2, 1.5, 0.6, 0.2, o);
    },
  },
  hitTick: {
    dur: 0.05,
    poly: 4,
    gain: 0.35,
    recipe: (c, o) => osc(c, 'square', 2400, 2000, 0, 0.03, filter(c, 'bandpass', 2400, 3, env(c, 0, 0.001, 0.7, 0.03, o))),
  },
  critTick: {
    dur: 0.12,
    poly: 4,
    gain: 0.45,
    recipe: (c, o) => {
      osc(c, 'square', 2400, 2400, 0, 0.03, filter(c, 'bandpass', 2400, 3, env(c, 0, 0.001, 0.7, 0.03, o)));
      osc(c, 'square', 3600, 3600, 0.04, 0.05, filter(c, 'bandpass', 3600, 3, env(c, 0.04, 0.001, 0.7, 0.05, o)));
    },
  },
  hurt: {
    dur: 0.25,
    poly: 2,
    gain: 0.55,
    recipe: (c, o) => {
      thump(c, 0, 140, 50, 0.18, 1, o);
      noiseSrc(c, 0, 0.12, filter(c, 'lowpass', 900, 1, env(c, 0, 0.002, 0.6, 0.12, o)));
    },
  },
  block: {
    dur: 0.4,
    poly: 3,
    gain: 0.4,
    recipe: (c, o) => bell(c, 0, 1400, 2.76, 3, 0.35, 0.6, o),
  },
  dash: {
    dur: 0.3,
    poly: 3,
    gain: 0.5,
    recipe: (c, o) => {
      noiseSrc(c, 0, 0.24, filter(c, 'bandpass', 500, 2, env(c, 0, 0.02, 0.9, 0.2, o), 3200, 0, 0.18));
      osc(c, 'sine', 180, 520, 0, 0.12, env(c, 0, 0.005, 0.25, 0.12, o));
    },
  },
  dashReady: {
    dur: 0.12,
    poly: 1,
    gain: 0.25,
    recipe: (c, o) => osc(c, 'triangle', 880, 1320, 0, 0.08, env(c, 0, 0.003, 0.5, 0.08, o)),
  },
  perfectDodge: {
    dur: 0.7,
    poly: 2,
    gain: 0.5,
    recipe: (c, o) => {
      noiseSrc(c, 0, 0.3, filter(c, 'bandpass', 6000, 2, env(c, 0, 0.25, 0.5, 0.05, o, 'lin'), 1500, 0, 0.3));
      bell(c, 0.25, 1760, 1.5, 2, 0.45, 0.4, o);
      bell(c, 0.3, 2637, 1.5, 1.5, 0.4, 0.25, o);
    },
  },
  kill: {
    dur: 0.9,
    poly: 2,
    gain: 0.75,
    recipe: (c, o) => {
      thump(c, 0, 120, 42, 0.45, 1.1, o);
      chord(c, 0.005, [587.3, 880, 1174.7], 0.5, 0.18, o, 'sawtooth', 5000);
      bell(c, 0.04, 2349, 2, 1.2, 0.6, 0.18, o);
      noiseSrc(c, 0, 0.08, filter(c, 'highpass', 4000, 0.7, env(c, 0, 0.001, 0.5, 0.08, o)));
    },
  },
  death: {
    dur: 1.0,
    poly: 1,
    gain: 0.6,
    recipe: (c, o) => {
      osc(c, 'sawtooth', 440, 60, 0, 0.8, filter(c, 'lowpass', 1600, 3, env(c, 0, 0.01, 0.5, 0.8, o), 200, 0, 0.8));
      thump(c, 0, 90, 30, 0.6, 1, o);
      noiseSrc(c, 0, 0.3, filter(c, 'lowpass', 600, 1, env(c, 0, 0.002, 0.6, 0.3, o)));
    },
  },
  explosion: {
    dur: 1.6,
    poly: 3,
    gain: 0.95,
    recipe: (c, o) => {
      const ws = shaper(c, 4, o);
      noiseSrc(c, 0, 1.4, filter(c, 'lowpass', 3200, 0.7, env(c, 0, 0.004, 1, 1.3, ws), 120, 0, 1.3));
      thump(c, 0, 70, 28, 0.9, 1.3, o);
      noiseSrc(c, 0, 0.05, filter(c, 'highpass', 2000, 0.7, env(c, 0, 0.001, 0.8, 0.05, o)));
    },
  },
  crate: {
    dur: 0.5,
    poly: 3,
    gain: 0.6,
    recipe: (c, o) => {
      for (let i = 0; i < 4; i++) noiseSrc(c, i * 0.035, 0.05, filter(c, 'bandpass', 900 + i * 500, 2, env(c, i * 0.035, 0.001, 0.8, 0.06, o)));
      bell(c, 0.02, 420, 1.7, 5, 0.3, 0.35, o);
      thump(c, 0, 100, 50, 0.15, 0.7, o);
    },
  },
  odReady: {
    dur: 0.5,
    poly: 1,
    gain: 0.4,
    recipe: (c, o) => {
      [587.3, 740, 880, 1174.7].forEach((f, i) => osc(c, 'square', f, f, i * 0.06, 0.08, filter(c, 'lowpass', 3000, 1, env(c, i * 0.06, 0.002, 0.4, 0.1, o))));
    },
  },
  odStart: {
    dur: 1.4,
    poly: 2,
    gain: 0.9,
    recipe: (c, o) => {
      // Signature: 350 ms riser → sub drop impact → electric tail.
      noiseSrc(c, 0, 0.36, filter(c, 'bandpass', 400, 3, env(c, 0, 0.34, 0.8, 0.02, o, 'lin'), 6000, 0, 0.36));
      osc(c, 'sawtooth', 110, 880, 0, 0.36, filter(c, 'lowpass', 600, 4, env(c, 0, 0.34, 0.35, 0.02, o, 'lin'), 5000, 0, 0.36));
      thump(c, 0.36, 160, 32, 0.9, 1.4, o);
      chord(c, 0.36, [146.8, 220, 293.7, 440], 0.9, 0.16, o, 'sawtooth', 2600);
      const ws = shaper(c, 8, o);
      noiseSrc(c, 0.36, 0.6, filter(c, 'highpass', 3500, 1, env(c, 0.36, 0.001, 0.35, 0.6, ws)));
    },
  },
  odEnd: {
    dur: 0.6,
    poly: 1,
    gain: 0.4,
    recipe: (c, o) => osc(c, 'sawtooth', 660, 90, 0, 0.5, filter(c, 'lowpass', 2500, 2, env(c, 0, 0.01, 0.4, 0.5, o), 200, 0, 0.5)),
  },
  threatUp: {
    dur: 0.8,
    poly: 1,
    gain: 0.55,
    recipe: (c, o) => {
      chord(c, 0, [146.8, 220, 293.7], 0.25, 0.22, o, 'sawtooth', 2200);
      chord(c, 0.18, [174.6, 261.6, 349.2], 0.5, 0.22, o, 'sawtooth', 2600);
      thump(c, 0.18, 110, 45, 0.3, 0.7, o);
    },
  },
  extractTick: {
    dur: 0.1,
    poly: 2,
    gain: 0.3,
    recipe: (c, o) => osc(c, 'sine', 1200, 1200, 0, 0.05, env(c, 0, 0.002, 0.6, 0.06, o)),
  },
  extractDone: {
    dur: 1.6,
    poly: 1,
    gain: 0.7,
    recipe: (c, o) => {
      chord(c, 0, [293.7, 370, 440, 587.3], 1.2, 0.16, o, 'triangle', 6000);
      bell(c, 0.02, 1174.7, 2, 1.5, 1.2, 0.25, o);
      bell(c, 0.12, 1760, 2, 1.2, 1, 0.18, o);
      thump(c, 0, 90, 45, 0.5, 0.9, o);
      noiseSrc(c, 0, 1, filter(c, 'highpass', 6000, 0.5, env(c, 0, 0.3, 0.2, 0.7, o, 'lin')));
    },
  },
  padOpen: {
    dur: 0.9,
    poly: 1,
    gain: 0.35,
    recipe: (c, o) => {
      bell(c, 0, 660, 1, 0.8, 0.8, 0.5, o);
      bell(c, 0.22, 990, 1, 0.6, 0.6, 0.3, o);
    },
  },
  pickup: {
    dur: 0.2,
    poly: 3,
    gain: 0.35,
    recipe: (c, o) => {
      osc(c, 'triangle', 1320, 1320, 0, 0.05, env(c, 0, 0.002, 0.5, 0.05, o));
      osc(c, 'triangle', 1980, 1980, 0.05, 0.08, env(c, 0.05, 0.002, 0.5, 0.08, o));
    },
  },
  core: {
    dur: 1.2,
    poly: 1,
    gain: 0.6,
    recipe: (c, o) => {
      chord(c, 0, [440, 554, 659, 880], 1, 0.15, o, 'square', 4000);
      thump(c, 0, 80, 40, 0.5, 0.8, o);
    },
  },
  alarm: {
    dur: 1.2,
    poly: 1,
    gain: 0.4,
    recipe: (c, o) => {
      for (let i = 0; i < 3; i++) {
        osc(c, 'square', 740, 740, i * 0.4, 0.18, filter(c, 'lowpass', 2500, 1, env(c, i * 0.4, 0.01, 0.4, 0.18, o, 'lin')));
        osc(c, 'square', 554, 554, i * 0.4 + 0.2, 0.18, filter(c, 'lowpass', 2500, 1, env(c, i * 0.4 + 0.2, 0.01, 0.4, 0.18, o, 'lin')));
      }
    },
  },
  hazardWarn: {
    dur: 0.5,
    poly: 2,
    gain: 0.3,
    recipe: (c, o) => osc(c, 'sawtooth', 120, 120, 0, 0.45, filter(c, 'bandpass', 900, 4, env(c, 0, 0.02, 0.5, 0.45, o, 'lin'))),
  },
  zap: {
    dur: 0.4,
    poly: 3,
    gain: 0.4,
    recipe: (c, o) => {
      const ws = shaper(c, 20, o);
      for (let i = 0; i < 6; i++) noiseSrc(c, i * 0.05 + Math.random() * 0.02, 0.03, filter(c, 'highpass', 2500, 1, env(c, i * 0.05, 0.001, 0.6, 0.04, ws)));
      osc(c, 'sawtooth', 60, 60, 0, 0.35, env(c, 0, 0.005, 0.2, 0.35, o, 'lin'));
    },
  },
  door: {
    dur: 0.45,
    poly: 2,
    gain: 0.3,
    recipe: (c, o) => {
      noiseSrc(c, 0, 0.35, filter(c, 'highpass', 2500, 0.7, env(c, 0, 0.02, 0.6, 0.33, o)));
      thump(c, 0.3, 120, 60, 0.12, 0.6, o);
    },
  },
  overheat: {
    dur: 0.8,
    poly: 2,
    gain: 0.45,
    recipe: (c, o) => {
      noiseSrc(c, 0, 0.7, filter(c, 'highpass', 3000, 0.7, env(c, 0, 0.01, 0.6, 0.7, o)));
      osc(c, 'square', 300, 300, 0, 0.04, env(c, 0, 0.001, 0.5, 0.04, o));
    },
  },
  beep: {
    dur: 0.2,
    poly: 1,
    gain: 0.4,
    recipe: (c, o) => osc(c, 'square', 880, 880, 0, 0.12, filter(c, 'lowpass', 3000, 1, env(c, 0, 0.002, 0.5, 0.13, o, 'lin'))),
  },
  go: {
    dur: 0.8,
    poly: 1,
    gain: 0.6,
    recipe: (c, o) => {
      osc(c, 'square', 1760, 1760, 0, 0.3, filter(c, 'lowpass', 4000, 1, env(c, 0, 0.002, 0.5, 0.3, o)));
      thump(c, 0, 140, 40, 0.5, 1, o);
      chord(c, 0, [293.7, 440, 587.3], 0.6, 0.15, o, 'sawtooth', 4000);
    },
  },
  uiClick: { dur: 0.06, poly: 2, gain: 0.25, recipe: (c, o) => osc(c, 'sine', 1500, 1200, 0, 0.03, env(c, 0, 0.001, 0.6, 0.03, o)) },
  uiBack: { dur: 0.1, poly: 2, gain: 0.25, recipe: (c, o) => osc(c, 'sine', 900, 500, 0, 0.06, env(c, 0, 0.001, 0.6, 0.06, o)) },
  uiConfirm: {
    dur: 0.25,
    poly: 2,
    gain: 0.3,
    recipe: (c, o) => {
      osc(c, 'triangle', 880, 880, 0, 0.06, env(c, 0, 0.002, 0.6, 0.06, o));
      osc(c, 'triangle', 1320, 1320, 0.06, 0.12, env(c, 0.06, 0.002, 0.6, 0.12, o));
    },
  },
  fuse: {
    dur: 0.55,
    poly: 2,
    gain: 0.35,
    recipe: (c, o) => {
      for (let i = 0; i < 5; i++) osc(c, 'square', 1800, 1800, i * 0.1, 0.04, env(c, i * 0.1, 0.001, 0.4, 0.04, o));
      noiseSrc(c, 0, 0.5, filter(c, 'highpass', 4000, 0.7, env(c, 0, 0.01, 0.3, 0.5, o, 'lin')));
    },
  },
  respawn: {
    dur: 0.7,
    poly: 2,
    gain: 0.4,
    recipe: (c, o) => {
      osc(c, 'sine', 200, 900, 0, 0.35, env(c, 0, 0.02, 0.4, 0.4, o));
      bell(c, 0.3, 1320, 1.5, 1, 0.4, 0.3, o);
    },
  },
  repulse: {
    dur: 0.6,
    poly: 2,
    gain: 0.6,
    recipe: (c, o) => {
      thump(c, 0, 220, 50, 0.35, 1, o);
      noiseSrc(c, 0, 0.3, filter(c, 'bandpass', 3000, 1.5, env(c, 0, 0.001, 0.7, 0.3, o), 400, 0, 0.3));
      bell(c, 0, 520, 3.1, 4, 0.4, 0.3, o);
    },
  },
  aegis: {
    dur: 0.6,
    poly: 2,
    gain: 0.45,
    recipe: (c, o) => {
      osc(c, 'sawtooth', 110, 220, 0, 0.3, filter(c, 'lowpass', 1200, 6, env(c, 0, 0.02, 0.4, 0.4, o)));
      bell(c, 0.05, 880, 1.41, 2, 0.4, 0.35, o);
    },
  },
  surge: {
    dur: 0.45,
    poly: 2,
    gain: 0.55,
    recipe: (c, o) => {
      SFX.dash.recipe(c, o);
      osc(c, 'sawtooth', 300, 1200, 0, 0.16, filter(c, 'lowpass', 3000, 3, env(c, 0, 0.005, 0.35, 0.18, o)));
    },
  },
  swap: {
    dur: 0.35,
    poly: 1,
    gain: 0.4,
    recipe: (c, o) => {
      noiseSrc(c, 0, 0.05, filter(c, 'bandpass', 2000, 2, env(c, 0, 0.001, 0.7, 0.05, o)));
      noiseSrc(c, 0.12, 0.05, filter(c, 'bandpass', 3000, 2, env(c, 0.12, 0.001, 0.7, 0.05, o)));
      bell(c, 0.15, 990, 2, 1, 0.2, 0.3, o);
    },
  },
};

export async function renderAll(sampleRate: number): Promise<Map<SfxId, AudioBuffer>> {
  const out = new Map<SfxId, AudioBuffer>();
  const ids = Object.keys(SFX) as SfxId[];
  await Promise.all(
    ids.map(async (id) => {
      const def = SFX[id];
      const ctx = new OfflineAudioContext(1, Math.ceil(def.dur * sampleRate), sampleRate);
      const master = ctx.createGain();
      master.gain.value = 1;
      master.connect(ctx.destination);
      def.recipe(ctx, master);
      try {
        out.set(id, await ctx.startRendering());
      } catch (err) {
        console.error(`[audio] failed to render ${id}`, err);
      }
    }),
  );
  return out;
}
