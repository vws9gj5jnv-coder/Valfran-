/**
 * Character (agent) definitions. Characters differ by ability and silhouette,
 * never by raw health or damage — there is no paid power.
 * Vertical slice: BOLT, TITAN and PULSE are complete (sim + visuals + AI).
 */

export type CharacterId = 'bolt' | 'titan' | 'pulse';

export type AbilityId = 'surge' | 'aegis' | 'repulse';

export interface AbilityDef {
  id: AbilityId;
  nameKey: string;
  cooldown: number;
  /** Seconds the effect lasts (0 = instant). */
  duration: number;
}

export interface SurgeParams {
  distance: number;
  duration: number;
}
export interface AegisParams {
  arcDeg: number;
  moveMul: number;
}
export interface RepulseParams {
  radius: number;
  damage: number;
  knockback: number;
}

export interface CharacterDef {
  id: CharacterId;
  nameKey: string;
  roleKey: string;
  /** Accent color used for emissive trims / UI. */
  accent: number;
  dashCharges: number;
  ability: AbilityDef;
  surge?: SurgeParams;
  aegis?: AegisParams;
  repulse?: RepulseParams;
  /** Silhouette parameters for the procedural model. */
  build: { shoulder: number; height: number; bulk: number };
}

export const CHARACTERS: Record<CharacterId, CharacterDef> = {
  bolt: {
    id: 'bolt',
    nameKey: 'char.bolt',
    roleKey: 'role.mobility',
    accent: 0xff7900,
    dashCharges: 1,
    ability: { id: 'surge', nameKey: 'ability.surge', cooldown: 8, duration: 0 },
    surge: { distance: 5.5, duration: 0.16 },
    build: { shoulder: 0.9, height: 1.0, bulk: 0.85 },
  },
  titan: {
    id: 'titan',
    nameKey: 'char.titan',
    roleKey: 'role.defense',
    accent: 0x35b8ff,
    dashCharges: 1,
    ability: { id: 'aegis', nameKey: 'ability.aegis', cooldown: 12, duration: 2.2 },
    aegis: { arcDeg: 130, moveMul: 0.8 },
    build: { shoulder: 1.2, height: 1.05, bulk: 1.2 },
  },
  pulse: {
    id: 'pulse',
    nameKey: 'char.pulse',
    roleKey: 'role.control',
    accent: 0xb36bff,
    dashCharges: 1,
    ability: { id: 'repulse', nameKey: 'ability.repulse', cooldown: 9, duration: 0 },
    repulse: { radius: 4, damage: 12, knockback: 13 },
    build: { shoulder: 1.0, height: 0.97, bulk: 1.0 },
  },
};

export const CHARACTER_IDS: CharacterId[] = ['bolt', 'titan', 'pulse'];
