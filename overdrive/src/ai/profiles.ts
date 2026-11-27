import type { WeaponId } from '../config/weapons';
import type { CharacterId } from '../config/characters';

export type BotProfileId = 'rookie' | 'aggressive' | 'defensive' | 'opportunist' | 'precise' | 'expert' | 'dummy';

export interface BotProfile {
  id: BotProfileId;
  /** Seconds before engaging a newly seen target (human-like ~0.2–0.5). */
  reaction: number;
  /** Std-dev of the aim error, degrees (drifts slowly, not per-frame jitter). */
  aimErrorDeg: number;
  /** Max aim rotation, rad/s. */
  turnRate: number;
  /** 0..1 how well the bot leads moving targets. */
  lead: number;
  /** Probability of dash-dodging a shot that would hit. */
  dodge: number;
  aggression: number;
  /** HP fraction under which the bot disengages. */
  caution: number;
  /** 0 = banks value early, 1 = keeps fighting to grow the bounty. */
  greed: number;
  abilitySkill: number;
  /** Chance to pause firing before overheating. */
  heatDiscipline: number;
  weapons: WeaponId[];
  characters: CharacterId[];
  /** Never shoots (training targets). */
  passive?: boolean;
}

export const BOT_PROFILES: Record<BotProfileId, BotProfile> = {
  rookie: { id: 'rookie', reaction: 0.5, aimErrorDeg: 9, turnRate: 5, lead: 0.2, dodge: 0.08, aggression: 0.45, caution: 0.25, greed: 0.35, abilitySkill: 0.3, heatDiscipline: 0.1, weapons: ['vortex'], characters: ['bolt', 'titan'] },
  aggressive: { id: 'aggressive', reaction: 0.32, aimErrorDeg: 6, turnRate: 8, lead: 0.55, dodge: 0.3, aggression: 0.95, caution: 0.15, greed: 0.75, abilitySkill: 0.6, heatDiscipline: 0.3, weapons: ['shock', 'vortex'], characters: ['bolt', 'pulse'] },
  defensive: { id: 'defensive', reaction: 0.3, aimErrorDeg: 5, turnRate: 7, lead: 0.6, dodge: 0.35, aggression: 0.45, caution: 0.5, greed: 0.2, abilitySkill: 0.65, heatDiscipline: 0.6, weapons: ['vortex', 'rail'], characters: ['titan', 'pulse'] },
  opportunist: { id: 'opportunist', reaction: 0.3, aimErrorDeg: 5.5, turnRate: 8, lead: 0.6, dodge: 0.3, aggression: 0.6, caution: 0.35, greed: 0.5, abilitySkill: 0.55, heatDiscipline: 0.5, weapons: ['vortex', 'shock'], characters: ['bolt', 'pulse', 'titan'] },
  precise: { id: 'precise', reaction: 0.28, aimErrorDeg: 3, turnRate: 9, lead: 0.85, dodge: 0.35, aggression: 0.55, caution: 0.4, greed: 0.45, abilitySkill: 0.6, heatDiscipline: 0.8, weapons: ['rail', 'vortex'], characters: ['titan', 'bolt'] },
  expert: { id: 'expert', reaction: 0.22, aimErrorDeg: 2.6, turnRate: 11, lead: 0.9, dodge: 0.55, aggression: 0.75, caution: 0.35, greed: 0.55, abilitySkill: 0.85, heatDiscipline: 0.9, weapons: ['vortex', 'shock', 'rail'], characters: ['bolt', 'titan', 'pulse'] },
  dummy: { id: 'dummy', reaction: 1, aimErrorDeg: 20, turnRate: 3, lead: 0, dodge: 0, aggression: 0, caution: 0, greed: 0, abilitySkill: 0, heatDiscipline: 0, weapons: ['vortex'], characters: ['titan'], passive: true },
};

export type Difficulty = 'easy' | 'normal' | 'hard';

/** Profile mix per difficulty (cycled to fill the lobby). */
export const DIFFICULTY_MIX: Record<Difficulty, BotProfileId[]> = {
  easy: ['rookie', 'rookie', 'defensive', 'rookie', 'opportunist', 'rookie', 'aggressive', 'rookie', 'defensive', 'rookie', 'rookie'],
  normal: ['rookie', 'aggressive', 'defensive', 'opportunist', 'precise', 'rookie', 'aggressive', 'opportunist', 'defensive', 'expert', 'rookie'],
  hard: ['aggressive', 'expert', 'precise', 'opportunist', 'expert', 'defensive', 'aggressive', 'precise', 'expert', 'opportunist', 'aggressive'],
};

export const DIFFICULTY_SCALE: Record<Difficulty, { reaction: number; aim: number; dodge: number }> = {
  easy: { reaction: 1.35, aim: 1.45, dodge: 0.5 },
  normal: { reaction: 1, aim: 1, dodge: 1 },
  hard: { reaction: 0.85, aim: 0.8, dodge: 1.25 },
};

/** Original call-signs. Bots are always labelled BOT in the UI. */
export const BOT_NAMES = [
  'KESTREL', 'VANTA', 'ROOK', 'NYX', 'SABLE', 'TORQUE', 'EMBER', 'QUILL', 'HAVOC', 'ION', 'BRAKK', 'JINX',
  'ONYX', 'RIVEN', 'TALON', 'CIPHER', 'MAKO', 'ZEAL', 'FLUX', 'GRIT', 'HALCYON', 'LUMEN', 'MOTH', 'PIKE',
];
