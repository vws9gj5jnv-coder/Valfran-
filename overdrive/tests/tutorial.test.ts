import { describe, expect, it } from 'vitest';
import { createMatch } from '../src/game/matchSetup';
import { TutorialScript, TUTORIAL_POINTS } from '../src/app/tutorial';
import { NavGrid } from '../src/ai/nav';
import { emptyInput, type InputCmd } from '../src/sim/types';

describe('tutorial script', () => {
  it('points are valid and the whole tutorial can be completed in under 2 minutes', () => {
    const { world: w, bots } = createMatch({
      seed: 7,
      difficulty: 'easy',
      players: 2,
      human: { name: 'T', character: 'bolt', weapon: 'vortex' },
      sandbox: true,
      profiles: ['dummy'],
    });
    for (const p of [TUTORIAL_POINTS.start, TUTORIAL_POINTS.beacon1, TUTORIAL_POINTS.dummy, TUTORIAL_POINTS.beacon2]) {
      expect(w.physics.overlaps(p.x, p.y, 0.45), `${p.x},${p.y}`).toBe(false);
    }
    const script = new TutorialScript(w, 0, 1);
    const nav = new NavGrid(w);
    const steps: string[] = [script.step];
    script.onStep = (s) => steps.push(s);
    const inputs: (InputCmd | undefined)[] = [];
    let path: { x: number; y: number }[] | null = null;
    let pathTarget = '';
    const goTo = (cmd: InputCmd, tx: number, ty: number) => {
      const me = w.players[0]!;
      const key = `${tx},${ty}`;
      if (key !== pathTarget || !path) {
        path = nav.findPath(me.x, me.y, tx, ty, false);
        pathTarget = key;
      }
      let wp = path?.[0] ?? { x: tx, y: ty };
      while (path && path.length > 1 && Math.hypot(wp.x - me.x, wp.y - me.y) < 0.6) {
        path.shift();
        wp = path[0]!;
      }
      const dx = wp.x - me.x;
      const dy = wp.y - me.y;
      const l = Math.hypot(dx, dy) || 1;
      cmd.moveX = dx / l;
      cmd.moveY = dy / l;
      return Math.hypot(tx - me.x, ty - me.y);
    };
    let t = 0;
    while (script.step !== 'rewards' && t < 60 * 120) {
      const me = w.players[0]!;
      const cmd = emptyInput();
      if (script.step === 'move') goTo(cmd, script.beacon!.x, script.beacon!.y);
      else if (script.step === 'shoot') {
        const d = w.players[1]!;
        cmd.aimX = d.x - me.x;
        cmd.aimY = d.y - me.y;
        cmd.fire = d.alive;
      } else if (script.step === 'dash') {
        const dist = goTo(cmd, script.beacon!.x, script.beacon!.y);
        cmd.dash = dist < 4.5 && me.dashCharges > 0;
      } else if (script.step === 'overdrive') cmd.overdrive = true;
      else if (script.step === 'extract') goTo(cmd, script.beacon!.x, script.beacon!.y);
      if (script.botsEnabled) bots.fillInputs(inputs);
      inputs[0] = cmd;
      w.step(inputs);
      bots.afterStep();
      script.tick();
      for (const e of w.events) script.event(e);
      t++;
    }
    expect(steps).toEqual(['move', 'shoot', 'dash', 'overdrive', 'extract', 'rewards']);
    // A competent first-timer takes longer than this scripted run, but it must stay well under 2 minutes.
    expect(t / 60).toBeLessThan(60);
    expect(w.players[0]!.secured).toBeGreaterThan(0);
  });
});
