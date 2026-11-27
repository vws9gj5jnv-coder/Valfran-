/**
 * Adaptive music: an original procedural track (124 BPM, D minor,
 * i–VI–III–VII) built from layered stems whose gains follow match
 * intensity. Notes are scheduled ahead of time on the audio clock
 * ("lookahead scheduler"), so timing is sample-accurate even if the main
 * thread hitches.
 *
 * Layers: 0 pad, 1 kick + bass, 2 hats + clap, 3 arp lead, 4 tension riser/filter.
 */

const BPM = 124;
const STEP = 60 / BPM / 4; // 16th note
// Dm – Bb – F – C (roots and triads in Hz, two octaves)
const ROOTS = [73.42, 58.27, 87.31, 65.41];
const TRIADS = [
  [293.66, 349.23, 440.0],
  [233.08, 293.66, 349.23],
  [349.23, 440.0, 523.25],
  [261.63, 329.63, 392.0],
];
const ARP = [0, 1, 2, 1, 0, 2, 1, 2];

export class Music {
  private readonly ctx: AudioContext;
  private readonly out: GainNode;
  private readonly layers: GainNode[] = [];
  private readonly filterNode: BiquadFilterNode;
  private kick: AudioBuffer | null = null;
  private hat: AudioBuffer | null = null;
  private clap: AudioBuffer | null = null;
  private step = 0;
  private nextTime = 0;
  private timer: number | null = null;
  private intensity = 0;
  private playing = false;

  constructor(ctx: AudioContext, dest: AudioNode) {
    this.ctx = ctx;
    this.out = ctx.createGain();
    this.out.gain.value = 0.0001;
    this.filterNode = ctx.createBiquadFilter();
    this.filterNode.type = 'lowpass';
    this.filterNode.frequency.value = 2200;
    this.filterNode.Q.value = 0.7;
    this.filterNode.connect(this.out);
    this.out.connect(dest);
    for (let i = 0; i < 5; i++) {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(this.filterNode);
      this.layers.push(g);
    }
    void this.prepareDrums();
  }

  private async prepareDrums(): Promise<void> {
    const sr = this.ctx.sampleRate;
    const render = async (dur: number, fn: (c: OfflineAudioContext) => void) => {
      const c = new OfflineAudioContext(1, Math.ceil(dur * sr), sr);
      fn(c);
      return c.startRendering();
    };
    try {
      this.kick = await render(0.4, (c) => {
        const o = c.createOscillator();
        const g = c.createGain();
        o.frequency.setValueAtTime(150, 0);
        o.frequency.exponentialRampToValueAtTime(42, 0.12);
        g.gain.setValueAtTime(1, 0);
        g.gain.exponentialRampToValueAtTime(0.001, 0.38);
        o.connect(g).connect(c.destination);
        o.start(0);
        o.stop(0.4);
      });
      const noiseBurst = (c: OfflineAudioContext, dur: number, hp: number, peak: number) => {
        const b = c.createBuffer(1, Math.ceil(dur * sr), sr);
        const d = b.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        const s = c.createBufferSource();
        s.buffer = b;
        const f = c.createBiquadFilter();
        f.type = 'highpass';
        f.frequency.value = hp;
        const g = c.createGain();
        g.gain.setValueAtTime(peak, 0);
        g.gain.exponentialRampToValueAtTime(0.001, dur);
        s.connect(f).connect(g).connect(c.destination);
        s.start(0);
      };
      this.hat = await render(0.06, (c) => noiseBurst(c, 0.06, 7000, 0.5));
      this.clap = await render(0.25, (c) => noiseBurst(c, 0.25, 1500, 0.8));
    } catch (err) {
      console.error('[music] drum render failed', err);
    }
  }

  start(): void {
    if (this.playing) return;
    this.playing = true;
    this.nextTime = this.ctx.currentTime + 0.1;
    this.out.gain.cancelScheduledValues(this.ctx.currentTime);
    this.out.gain.setTargetAtTime(1, this.ctx.currentTime, 0.4);
    this.timer = window.setInterval(() => this.schedule(), 25);
  }

  stop(): void {
    if (!this.playing) return;
    this.playing = false;
    this.out.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.3);
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
  }

  /** 0 = menu ambience … 4 = final call / extraction under fire. */
  setIntensity(level: number): void {
    const l = Math.max(0, Math.min(4, level));
    if (Math.abs(l - this.intensity) < 0.01) return;
    this.intensity = l;
    const t = this.ctx.currentTime;
    const targets = [0.55, l >= 1 ? 0.9 : 0, l >= 2 ? 0.55 : 0, l >= 3 ? 0.45 : 0, l >= 4 ? 0.5 : 0];
    targets.forEach((v, i) => this.layers[i]!.gain.setTargetAtTime(v, t, 0.6));
    this.filterNode.frequency.setTargetAtTime(1400 + l * 1300, t, 0.8);
  }

  private schedule(): void {
    const ahead = this.ctx.currentTime + 0.12;
    while (this.nextTime < ahead) {
      this.playStep(this.step, this.nextTime);
      this.step = (this.step + 1) % 64;
      this.nextTime += STEP;
    }
  }

  private sample(buf: AudioBuffer | null, t: number, layer: number, gain: number, rate = 1): void {
    if (!buf) return;
    const s = this.ctx.createBufferSource();
    s.buffer = buf;
    s.playbackRate.value = rate;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    s.connect(g).connect(this.layers[layer]!);
    s.start(t);
  }

  private tone(type: OscillatorType, f: number, t: number, dur: number, layer: number, peak: number, cutoff = 3000): void {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.value = f;
    const fl = this.ctx.createBiquadFilter();
    fl.type = 'lowpass';
    fl.frequency.setValueAtTime(cutoff, t);
    fl.frequency.exponentialRampToValueAtTime(Math.max(200, cutoff * 0.3), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(fl).connect(g).connect(this.layers[layer]!);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private playStep(step: number, t: number): void {
    const bar = Math.floor(step / 16) % 4;
    const s = step % 16;
    const root = ROOTS[bar]!;
    const triad = TRIADS[bar]!;
    // Layer 0: pad (one chord per bar, long release).
    if (s === 0) for (const f of triad) this.tone('sawtooth', f / 2, t, STEP * 15, 0, 0.035, 1200);
    // Layer 1: four-on-the-floor + offbeat bass.
    if (s % 4 === 0) this.sample(this.kick, t, 1, 0.9);
    if (s % 4 === 2) this.tone('sawtooth', root, t, STEP * 1.6, 1, 0.16, 900);
    if (s === 14) this.tone('square', root * 2, t, STEP, 1, 0.06, 1200);
    // Layer 2: hats (16ths with accents) and clap on 2 & 4.
    this.sample(this.hat, t, 2, s % 2 === 0 ? 0.35 : 0.18, s % 4 === 2 ? 1.1 : 1);
    if (s === 4 || s === 12) this.sample(this.clap, t, 2, 0.55);
    // Layer 3: arpeggiated lead.
    if (s % 2 === 0) {
      const n = triad[ARP[(s / 2) % ARP.length]!]!;
      this.tone('square', n * (s >= 8 ? 2 : 1), t, STEP * 1.4, 3, 0.05, 3500);
    }
    // Layer 4: tension — 16th pulse on the root, rising every bar.
    this.tone('sawtooth', root * 4 * (1 + bar * 0.06), t, STEP * 0.6, 4, 0.025, 5000);
  }
}
