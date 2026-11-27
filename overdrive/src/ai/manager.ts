import type { World } from '../sim/world';
import type { InputCmd } from '../sim/types';
import { BotBrain } from './bot';
import { NavGrid } from './nav';
import { BOT_PROFILES, DIFFICULTY_SCALE, type BotProfile, type BotProfileId, type Difficulty } from './profiles';

/**
 * Owns the bots of one match: shared nav grid, event fan-out (hearing,
 * destructible changes) and per-tick input generation.
 */
export class BotManager {
  readonly nav: NavGrid;
  readonly bots: BotBrain[] = [];
  private readonly world: World;

  constructor(world: World, bots: { id: number; profile: BotProfileId }[], difficulty: Difficulty, seed: number) {
    this.world = world;
    this.nav = new NavGrid(world);
    const scale = DIFFICULTY_SCALE[difficulty];
    for (const b of bots) {
      const base = BOT_PROFILES[b.profile];
      const profile: BotProfile = {
        ...base,
        reaction: base.reaction * scale.reaction,
        aimErrorDeg: base.aimErrorDeg * scale.aim,
        dodge: Math.min(0.95, base.dodge * scale.dodge),
      };
      this.bots.push(new BotBrain(world, this.nav, b.id, profile, seed * 31 + b.id * 7919));
    }
  }

  /** Writes bot inputs into `out` (indexed by player id). */
  fillInputs(out: (InputCmd | undefined)[]): void {
    for (const b of this.bots) out[b.id] = b.think();
  }

  /** Must be called after every world step. */
  afterStep(): void {
    const w = this.world;
    let navDirty = false;
    for (const e of w.events) {
      switch (e.t) {
        case 'shot':
          for (const b of this.bots) if (b.id !== e.p) b.hear(e.x, e.y);
          break;
        case 'rail':
          for (const b of this.bots) if (b.id !== e.p) b.hear(e.x0, e.y0);
          break;
        case 'explosion':
          for (const b of this.bots) b.hear(e.x, e.y);
          // The barrel is gone and nearby crates may be too.
          this.nav.refreshDynamic(e.x - e.radius, e.y - e.radius, e.x + e.radius, e.y + e.radius);
          navDirty = true;
          break;
        case 'barrelRespawn': {
          const b = w.barrels[e.id]!;
          this.nav.refreshDynamic(b.x - 1, b.y - 1, b.x + 1, b.y + 1);
          navDirty = true;
          break;
        }
        case 'crateBroken':
        case 'crateRespawn': {
          const c = w.crates[e.id]!;
          this.nav.refreshDynamic(c.minX, c.minY, c.maxX, c.maxY);
          navDirty = true;
          break;
        }
        case 'door': {
          const d = w.doors[e.id]!;
          if (d.mode === 'shutter') {
            this.nav.refreshDynamic(d.minX, d.minY, d.maxX, d.maxY);
            navDirty = true;
          }
          break;
        }
        default:
          break;
      }
    }
    if (navDirty) for (const b of this.bots) b.onWorldChanged();
  }
}
