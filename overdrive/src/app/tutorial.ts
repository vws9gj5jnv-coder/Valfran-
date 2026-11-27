/**
 * First-launch interactive tutorial (< 2 min, skippable): move → shoot →
 * dash → OVERDRIVE → extract → rewards, all inside the real arena with the
 * real rules. The script is DOM-free so it is covered by automated tests.
 */
import type { SimEvent } from '../sim/types';
import type { World } from '../sim/world';

export type TutorialStep = 'move' | 'shoot' | 'dash' | 'overdrive' | 'extract' | 'rewards';

export const TUTORIAL_STEPS: TutorialStep[] = ['move', 'shoot', 'dash', 'overdrive', 'extract', 'rewards'];

export const TUTORIAL_POINTS = {
  start: { x: 14, y: 0.5 },
  beacon1: { x: 18.5, y: 1.8 },
  dummy: { x: 13, y: 2.6 },
  beacon2: { x: 18, y: -5.5 },
  /** Extraction pad index opened for the tutorial (mirror of the NW pad). */
  pad: 3,
};

export class TutorialScript {
  step: TutorialStep = 'move';
  beacon: { x: number; y: number } | null = TUTORIAL_POINTS.beacon1;
  /** Bots act only from the shooting step on. */
  botsEnabled = false;
  onStep: ((s: TutorialStep) => void) | null = null;
  private readonly w: World;
  private readonly me: number;
  private readonly dummy: number;
  private odAt = -1;

  constructor(world: World, meId: number, dummyId: number) {
    this.w = world;
    this.me = meId;
    this.dummy = dummyId;
    const p = world.players[meId]!;
    this.place(meId, TUTORIAL_POINTS.start.x, TUTORIAL_POINTS.start.y);
    p.aim = 0;
    this.park();
  }

  private place(id: number, x: number, y: number): void {
    const p = this.w.players[id]!;
    p.x = p.prevX = x;
    p.y = p.prevY = y;
    p.vx = p.vy = p.kx = p.ky = 0;
  }

  private park(): void {
    // The drone waits out of the way until it is needed.
    this.place(this.dummy, 30, -20);
  }

  private go(s: TutorialStep): void {
    this.step = s;
    const w = this.w;
    const me = w.players[this.me]!;
    switch (s) {
      case 'shoot': {
        this.beacon = null;
        const d = w.players[this.dummy]!;
        this.place(this.dummy, TUTORIAL_POINTS.dummy.x, TUTORIAL_POINTS.dummy.y);
        d.hp = 45;
        d.invuln = 0;
        this.botsEnabled = true;
        break;
      }
      case 'dash':
        this.beacon = TUTORIAL_POINTS.beacon2;
        me.dashCharges = Math.max(1, me.dashCharges);
        break;
      case 'overdrive':
        this.beacon = null;
        me.overdrive = 100;
        w.emit({ t: 'overdriveReady', p: me.id });
        break;
      case 'extract': {
        const pad = w.pads[TUTORIAL_POINTS.pad]!;
        if (me.carried <= 0) me.carried = 150;
        pad.state = 'open';
        w.extractionOnline = true;
        this.beacon = { x: pad.x, y: pad.y };
        break;
      }
      case 'rewards':
        this.beacon = null;
        break;
      default:
        break;
    }
    this.onStep?.(s);
  }

  tick(): void {
    const w = this.w;
    const me = w.players[this.me]!;
    if (!me.alive) return;
    if (this.step !== 'shoot' && this.step !== 'rewards') {
      // Keep the drone parked outside its step (it may respawn anywhere).
      const d = w.players[this.dummy]!;
      if (d.alive && Math.hypot(d.x - 30, d.y + 20) > 0.5) this.park();
    }
    switch (this.step) {
      case 'move':
        if (Math.hypot(me.x - this.beacon!.x, me.y - this.beacon!.y) < 1.7) this.go('shoot');
        break;
      case 'dash': {
        const near = Math.hypot(me.x - this.beacon!.x, me.y - this.beacon!.y) < 2.2;
        const dashed = me.dashTimer > 0 || w.time - me.lastDashEndAt < 0.8;
        if (near && dashed) this.go('overdrive');
        break;
      }
      case 'overdrive':
        if (this.odAt > 0 && w.time - this.odAt > 1.6) this.go('extract');
        break;
      default:
        break;
    }
  }

  event(e: SimEvent): void {
    if (e.t === 'kill' && e.killer === this.me && this.step === 'shoot') this.go('dash');
    if (e.t === 'overdriveStart' && e.p === this.me && this.step === 'overdrive') this.odAt = this.w.time;
    if (e.t === 'extractDone' && e.p === this.me && this.step === 'extract') this.go('rewards');
  }
}
