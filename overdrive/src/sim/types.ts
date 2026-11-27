import type { AABB } from '../core/math';
import type { CharacterId, AbilityId } from '../config/characters';
import type { WeaponId } from '../config/weapons';

/** One tick of intent from a controller (human input layer, bot brain, or network). */
export interface InputCmd {
  /** Movement stick, length ≤ 1. */
  moveX: number;
  moveY: number;
  /** Aim direction; length < 0.15 means "not aiming" (face movement). */
  aimX: number;
  aimY: number;
  /** Trigger held. For charge weapons, releasing fires. */
  fire: boolean;
  /** Edge-triggered actions (true only on the tick they are pressed). */
  dash: boolean;
  ability: boolean;
  overdrive: boolean;
  interact: boolean;
}

export function emptyInput(): InputCmd {
  return { moveX: 0, moveY: 0, aimX: 0, aimY: 0, fire: false, dash: false, ability: false, overdrive: false, interact: false };
}

export interface PlayerStats {
  kills: number;
  deaths: number;
  assists: number;
  damageDealt: number;
  damageTaken: number;
  shotsFired: number;
  shotsHit: number;
  extractions: number;
  bestExtraction: number;
  maxBounty: number;
  maxThreat: number;
  longestLife: number;
  perfectDodges: number;
  overdrives: number;
  cellsCollected: number;
  /** Kills on targets at least two threat levels above the killer. */
  giantSlayer: number;
  firstKillAt: number;
}

export function emptyStats(): PlayerStats {
  return {
    kills: 0,
    deaths: 0,
    assists: 0,
    damageDealt: 0,
    damageTaken: 0,
    shotsFired: 0,
    shotsHit: 0,
    extractions: 0,
    bestExtraction: 0,
    maxBounty: 0,
    maxThreat: 0,
    longestLife: 0,
    perfectDodges: 0,
    overdrives: 0,
    cellsCollected: 0,
    giantSlayer: 0,
    firstKillAt: -1,
  };
}

export interface DamageRecord {
  attacker: number;
  amount: number;
  time: number;
}

export interface Player {
  id: number;
  name: string;
  isBot: boolean;
  character: CharacterId;
  weapon: WeaponId;
  /** Weapon chosen in the loadout; restored on respawn. */
  loadout: WeaponId;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  /** Knockback velocity, decays independently of steering. */
  kx: number;
  ky: number;
  aim: number;
  aiming: boolean;
  hp: number;
  alive: boolean;
  respawnTimer: number;
  invuln: number;
  lastDamageAt: number;
  // dash
  dashCharges: number;
  dashRecharge: number;
  dashTimer: number;
  dashDirX: number;
  dashDirY: number;
  dashSpeed: number;
  dashIsSurge: boolean;
  iframes: number;
  dodgedThisDash: boolean;
  slideTimer: number;
  lastDashEndAt: number;
  // weapon
  fireCooldown: number;
  heat: number;
  overheat: number;
  lastShotAt: number;
  /** Seconds spent charging, or -1 when not charging. */
  charge: number;
  firing: boolean;
  // overdrive / ability
  overdrive: number;
  overdriveTimer: number;
  abilityCooldown: number;
  abilityTimer: number;
  // economy
  streak: number;
  threat: number;
  carried: number;
  secured: number;
  // extraction
  extractPad: number;
  extractProgress: number;
  // misc
  revealedUntil: number;
  nextRevealAt: number;
  hazardTick: number;
  lifeStart: number;
  lastKillAt: number;
  /** Kills chained within the multi-kill window. */
  multi: number;
  /** Trigger-pull counter, used so multi-pellet shots count once for accuracy. */
  shotSeq: number;
  lastHitShot: number;
  pendingDeath: boolean;
  damageLog: DamageRecord[];
  stats: PlayerStats;
}

export interface Projectile {
  active: boolean;
  id: number;
  owner: number;
  weapon: WeaponId;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  traveled: number;
  range: number;
  dashBoosted: boolean;
  /** Trigger pull this projectile belongs to. */
  shot: number;
}

export type PickupKind = 'cell' | 'shard' | 'core' | 'weapon';

export interface Pickup {
  id: number;
  kind: PickupKind;
  x: number;
  y: number;
  value: number;
  weapon: WeaponId | null;
  active: boolean;
  /** Time at which an inactive spot respawns (cells/pods), or -1. */
  respawnAt: number;
  /** Time at which an active temporary pickup disappears, or -1. */
  expireAt: number;
  /** Fixed spot pickups respawn, dropped ones are removed. */
  persistent: boolean;
}

export interface Crate extends AABB {
  id: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnAt: number;
}

export interface Barrel {
  id: number;
  x: number;
  y: number;
  r: number;
  hp: number;
  alive: boolean;
  /** Seconds until detonation, -1 when idle. */
  fuse: number;
  lastAttacker: number;
  respawnAt: number;
}

export interface Door extends AABB {
  id: number;
  mode: 'auto' | 'shutter';
  /** 0 closed … 1 open. Blocks while < 0.6. */
  open: number;
  forcedOpenUntil: number;
}

export type HazardState = 'idle' | 'warn' | 'active';

export interface Hazard extends AABB {
  id: number;
  dps: number;
  state: HazardState;
  timer: number;
}

export type PadState = 'closed' | 'open' | 'cooldown';

export interface ExtractionPad {
  id: number;
  x: number;
  y: number;
  state: PadState;
  timer: number;
  contested: boolean;
}

export type MatchPhase = 'intro' | 'live' | 'ended';

export type DynamicEventId = 'core' | 'bountyReveal' | 'breach' | 'overload' | 'extractionOnline' | 'finalCall';

export type HighlightType = 'multiKill' | 'overlordDown' | 'lastSecondExtraction' | 'clutchKill' | 'perfectDodge' | 'bigExtraction';

export interface Highlight {
  type: HighlightType;
  player: number;
  time: number;
  x: number;
  y: number;
  value: number;
}

export type SimEvent =
  | { t: 'shot'; p: number; weapon: WeaponId; x: number; y: number; dx: number; dy: number; boosted: boolean }
  | { t: 'rail'; p: number; x0: number; y0: number; x1: number; y1: number; charge: number; perfect: boolean }
  | { t: 'chargeStart'; p: number }
  | { t: 'hit'; target: number; attacker: number; amount: number; crit: boolean; x: number; y: number; dx: number; dy: number; source: DamageSource }
  | { t: 'blocked'; p: number; x: number; y: number }
  | { t: 'spawnShield'; p: number; x: number; y: number }
  | { t: 'impact'; x: number; y: number; nx: number; ny: number; weapon: WeaponId; target: 'wall' | 'crate' | 'barrel' }
  | { t: 'kill'; killer: number; victim: number; source: DamageSource; bounty: number; assists: number[]; x: number; y: number; victimThreat: number; killerStreak: number }
  | { t: 'assist'; p: number; victim: number; value: number }
  | { t: 'respawn'; p: number; x: number; y: number }
  | { t: 'dash'; p: number; x: number; y: number; dx: number; dy: number; surge: boolean }
  | { t: 'dashReady'; p: number }
  | { t: 'perfectDodge'; p: number; x: number; y: number }
  | { t: 'overdriveReady'; p: number }
  | { t: 'overdriveStart'; p: number; x: number; y: number }
  | { t: 'overdriveEnd'; p: number }
  | { t: 'ability'; p: number; ability: AbilityId; x: number; y: number; aim: number }
  | { t: 'abilityEnd'; p: number; ability: AbilityId }
  | { t: 'threatUp'; p: number; level: number }
  | { t: 'extractStart'; p: number; pad: number }
  | { t: 'extractCancel'; p: number; pad: number }
  | { t: 'extractDone'; p: number; pad: number; amount: number }
  | { t: 'padOpen'; pad: number }
  | { t: 'padClose'; pad: number }
  | { t: 'pickup'; p: number; kind: PickupKind; value: number; x: number; y: number }
  | { t: 'weaponSwap'; p: number; weapon: WeaponId }
  | { t: 'crateBroken'; id: number; x: number; y: number; by: number }
  | { t: 'crateRespawn'; id: number }
  | { t: 'barrelFuse'; id: number }
  | { t: 'explosion'; x: number; y: number; radius: number; owner: number }
  | { t: 'barrelRespawn'; id: number }
  | { t: 'overheat'; p: number }
  | { t: 'reveal'; p: number; x: number; y: number }
  | { t: 'hazard'; id: number; state: HazardState }
  | { t: 'door'; id: number; open: boolean }
  | { t: 'dynamicEvent'; id: DynamicEventId; phase: 'warn' | 'start' | 'end'; x?: number; y?: number }
  | { t: 'phase'; phase: MatchPhase }
  | { t: 'countdown'; n: number }
  | { t: 'shardsDropped'; x: number; y: number; count: number };

export type DamageSource = WeaponId | 'barrel' | 'hazard' | 'repulse';

export interface PlayerSetup {
  name: string;
  isBot: boolean;
  character: CharacterId;
  weapon: WeaponId;
}
