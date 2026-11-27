import { angleDiff } from '../core/math';
import { WEAPONS } from '../config/weapons';
import type { Player } from '../sim/types';
import type { World } from '../sim/world';

/**
 * Picks the auto-fire target: closest visible enemy in range, weighted
 * toward where the player is already looking. Uses only what the player
 * can see (same perception rules as bots), so it never reveals hidden enemies.
 */
export function pickAutoTarget(w: World, me: Player, preferAngle: number | null): Player | null {
  const def = WEAPONS[me.weapon];
  let best: Player | null = null;
  let bestScore = Infinity;
  for (const o of w.players) {
    if (o.id === me.id || !o.alive) continue;
    const dx = o.x - me.x;
    const dy = o.y - me.y;
    const d = Math.hypot(dx, dy);
    if (d > def.aimAssistRange) continue;
    if (!w.physics.lineOfSight(me.x, me.y, o.x, o.y, 0.1)) continue;
    let score = d;
    if (preferAngle !== null) score += Math.abs(angleDiff(preferAngle, Math.atan2(dy, dx))) * 3;
    if (o.hp < 40) score -= 1.5;
    if (score < bestScore) {
      bestScore = score;
      best = o;
    }
  }
  return best;
}

/**
 * Gentle magnetism for manual aim: only inside a narrow cone, only partially.
 * strength 0..1 (settings). Returns the corrected angle.
 */
export function assistAim(w: World, me: Player, angle: number, strength: number): number {
  if (strength <= 0) return angle;
  const def = WEAPONS[me.weapon];
  const cone = (8 + 6 * strength) * (Math.PI / 180);
  let bestDiff = 0;
  let found = false;
  let bestAbs = Infinity;
  for (const o of w.players) {
    if (o.id === me.id || !o.alive) continue;
    const dx = o.x - me.x;
    const dy = o.y - me.y;
    const d = Math.hypot(dx, dy);
    if (d > def.range) continue;
    const diff = angleDiff(angle, Math.atan2(dy, dx));
    if (Math.abs(diff) > cone || Math.abs(diff) >= bestAbs) continue;
    if (!w.physics.lineOfSight(me.x, me.y, o.x, o.y, 0.1)) continue;
    bestAbs = Math.abs(diff);
    bestDiff = diff;
    found = true;
  }
  return found ? angle + bestDiff * 0.5 * strength : angle;
}

/** Leads the target for projectile weapons (used by auto-fire only). */
export function leadAngle(me: Player, target: Player): number {
  const def = WEAPONS[me.weapon];
  const dx = target.x - me.x;
  const dy = target.y - me.y;
  const t = def.projectileSpeed > 0 ? Math.hypot(dx, dy) / def.projectileSpeed : 0;
  // Partial lead: assistance, not perfection.
  return Math.atan2(dy + target.vy * t * 0.6, dx + target.vx * t * 0.6);
}
