/**
 * Weapon definitions. Every gameplay number lives here (data-driven): the
 * simulation reads these, the balance simulator sweeps them, and a future
 * remote-config layer can override them without shipping a new build.
 *
 * Vertical slice ships three fully-finished weapons (VORTEX, SHOCK, RAIL).
 * The remaining arsenal from the design brief is tracked in docs/PROJECT_TRACKER.md.
 */

export type WeaponId = 'vortex' | 'shock' | 'rail';

export type CritRule =
  /** Hit the target's back arc (relative to where they aim). */
  | { type: 'back'; mult: number; arcDeg: number }
  /** Target closer than `range`. */
  | { type: 'pointBlank'; mult: number; range: number }
  /** Release a charge inside the perfect window after full charge. */
  | { type: 'perfectCharge'; mult: number };

export interface ChargeSpec {
  /** Seconds to reach full charge. */
  time: number;
  /** Minimum fraction before a release fires at all. */
  minFrac: number;
  /** Damage at minFrac; linearly scales to `damage` at full charge. */
  minDamage: number;
  /** Seconds after full charge during which a release is "perfect". */
  perfectWindow: number;
  /** Movement speed multiplier while charging. */
  moveMul: number;
}

export interface WeaponDef {
  id: WeaponId;
  /** i18n key prefix: weapon.<id>.name / weapon.<id>.desc */
  nameKey: string;
  damage: number;
  /** Seconds between shots (before fire-rate multipliers). */
  fireInterval: number;
  /** 0 = hitscan. */
  projectileSpeed: number;
  projectileRadius: number;
  range: number;
  pellets: number;
  /** Total cone in degrees (pellets distributed across it, plus jitter). */
  spreadDeg: number;
  /** Extra spread at full move speed. */
  moveSpreadDeg: number;
  /** Damage falloff: full until falloffStart, scales to falloffMin at range. */
  falloffStart: number;
  falloffMin: number;
  heatPerShot: number;
  coolPerSec: number;
  /** Lockout when heat reaches 1. */
  overheatLock: number;
  /** Delay without firing before heat starts dissipating. */
  coolDelay: number;
  knockback: number;
  /** Push applied to the shooter (opposite of aim). */
  selfRecoil: number;
  /** Movement speed multiplier while the trigger is held. */
  fireMoveMul: number;
  crit: CritRule;
  charge?: ChargeSpec;
  /** Number of extra targets a shot passes through. */
  pierce: number;
  /** Damage multiplier after each pierce. */
  pierceFalloff: number;
  /** Bonus when firing shortly after a dash. */
  dashBonus?: { window: number; spreadMul: number; damageMul: number };
  /** Max range at which aim assist / auto-fire picks targets. */
  aimAssistRange: number;
  /** Preferred engagement distance (AI + aim assist). */
  idealRange: number;
  /** Overdrive gauge per point of damage dealt (weapons with burst damage gain less per point). */
  overdrivePerDamage: number;
  /** Render hints. */
  tracerColor: number;
  tracerLength: number;
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  vortex: {
    id: 'vortex',
    nameKey: 'weapon.vortex',
    damage: 8,
    fireInterval: 0.095,
    projectileSpeed: 44,
    projectileRadius: 0.14,
    range: 15,
    pellets: 1,
    spreadDeg: 2.5,
    moveSpreadDeg: 2.5,
    falloffStart: 11,
    falloffMin: 0.7,
    heatPerShot: 0.042,
    coolPerSec: 0.65,
    overheatLock: 1.1,
    coolDelay: 0.25,
    knockback: 0.6,
    selfRecoil: 0,
    fireMoveMul: 0.92,
    crit: { type: 'back', mult: 1.3, arcDeg: 100 },
    pierce: 0,
    pierceFalloff: 1,
    aimAssistRange: 14,
    idealRange: 8,
    overdrivePerDamage: 0.09,
    tracerColor: 0xffb347,
    tracerLength: 1.1,
  },
  shock: {
    id: 'shock',
    nameKey: 'weapon.shock',
    damage: 9,
    fireInterval: 0.72,
    projectileSpeed: 36,
    projectileRadius: 0.16,
    range: 8,
    pellets: 8,
    spreadDeg: 24,
    moveSpreadDeg: 4,
    falloffStart: 4,
    falloffMin: 0.45,
    heatPerShot: 0.24,
    coolPerSec: 0.55,
    overheatLock: 1.2,
    coolDelay: 0.35,
    knockback: 1.1,
    selfRecoil: 3.2,
    fireMoveMul: 1,
    crit: { type: 'pointBlank', mult: 1.2, range: 2.6 },
    pierce: 0,
    pierceFalloff: 1,
    dashBonus: { window: 0.6, spreadMul: 0.55, damageMul: 1.15 },
    aimAssistRange: 7,
    idealRange: 3,
    overdrivePerDamage: 0.08,
    tracerColor: 0x35b8ff,
    tracerLength: 0.6,
  },
  rail: {
    id: 'rail',
    nameKey: 'weapon.rail',
    damage: 56,
    fireInterval: 0.55,
    projectileSpeed: 0,
    projectileRadius: 0.18,
    range: 28,
    pellets: 1,
    spreadDeg: 0,
    moveSpreadDeg: 1.2,
    falloffStart: 28,
    falloffMin: 1,
    heatPerShot: 0,
    coolPerSec: 1,
    overheatLock: 0,
    coolDelay: 0,
    knockback: 4,
    selfRecoil: 2.2,
    fireMoveMul: 1,
    crit: { type: 'perfectCharge', mult: 1.2 },
    charge: { time: 0.75, minFrac: 0.25, minDamage: 18, perfectWindow: 0.22, moveMul: 0.7 },
    pierce: 1,
    pierceFalloff: 0.5,
    aimAssistRange: 22,
    idealRange: 15,
    overdrivePerDamage: 0.08,
    tracerColor: 0xedf2f7,
    tracerLength: 0,
  },
};

export const WEAPON_IDS: WeaponId[] = ['vortex', 'shock', 'rail'];
