/**
 * Global balance parameters. Starting values come from the design brief
 * (section 39) and were then tuned with `npm run balance` (see docs/BALANCE.md).
 */

export interface ThreatLevelDef {
  level: number;
  nameKey: string;
  /** Minimum kill streak (kills since last death / extraction). */
  minStreak: number;
  speedMul: number;
  dashCooldownMul: number;
  damageMul: number;
  overdriveGainMul: number;
  /** Extra bounty paid to whoever eliminates this player. */
  bountyBonus: number;
  reveal: 'none' | 'periodic' | 'constant';
}

/**
 * Diminishing returns: each tier adds less than the previous one, and raw
 * damage never exceeds +12 %. Mobility and tempo grow, durability does not.
 */
export const THREAT_LEVELS: ThreatLevelDef[] = [
  { level: 0, nameKey: 'threat.0', minStreak: 0, speedMul: 1.0, dashCooldownMul: 1.0, damageMul: 1.0, overdriveGainMul: 1.0, bountyBonus: 0, reveal: 'none' },
  { level: 1, nameKey: 'threat.1', minStreak: 1, speedMul: 1.03, dashCooldownMul: 0.95, damageMul: 1.0, overdriveGainMul: 1.1, bountyBonus: 15, reveal: 'none' },
  { level: 2, nameKey: 'threat.2', minStreak: 2, speedMul: 1.06, dashCooldownMul: 0.85, damageMul: 1.03, overdriveGainMul: 1.15, bountyBonus: 35, reveal: 'none' },
  { level: 3, nameKey: 'threat.3', minStreak: 3, speedMul: 1.08, dashCooldownMul: 0.8, damageMul: 1.06, overdriveGainMul: 1.2, bountyBonus: 60, reveal: 'none' },
  { level: 4, nameKey: 'threat.4', minStreak: 5, speedMul: 1.1, dashCooldownMul: 0.75, damageMul: 1.09, overdriveGainMul: 1.22, bountyBonus: 100, reveal: 'periodic' },
  { level: 5, nameKey: 'threat.5', minStreak: 8, speedMul: 1.11, dashCooldownMul: 0.72, damageMul: 1.12, overdriveGainMul: 1.25, bountyBonus: 160, reveal: 'constant' },
];

export function threatForStreak(streak: number): number {
  let lvl = 0;
  for (const t of THREAT_LEVELS) if (streak >= t.minStreak) lvl = t.level;
  return lvl;
}

export interface MovementConfig {
  radius: number;
  maxSpeed: number;
  accel: number;
  decel: number;
  /** Fraction of control kept while sliding out of a dash. */
  slideControl: number;
  dashDistance: number;
  dashDuration: number;
  dashCooldown: number;
  /** Projectile immunity window from the start of the dash. */
  dashIFrames: number;
  slideDuration: number;
  /** Exit speed as multiple of max speed right after the dash. */
  slideExitMul: number;
  knockbackDecay: number;
}

export const MOVEMENT: MovementConfig = {
  radius: 0.45,
  maxSpeed: 6,
  accel: 85,
  decel: 55,
  slideControl: 0.35,
  dashDistance: 4,
  dashDuration: 0.14,
  dashCooldown: 4,
  dashIFrames: 0.13,
  slideDuration: 0.2,
  slideExitMul: 1.35,
  knockbackDecay: 9,
};

export interface OverdriveConfig {
  duration: number;
  speedMul: number;
  fireRateMul: number;
  dashCooldownMul: number;
  abilityCooldownMul: number;
  /** Radial push applied on activation to enemies within radius. */
  activationRadius: number;
  activationKnockback: number;
  gainKill: number;
  gainAssist: number;
  gainPerfectDodge: number;
  gainCell: number;
  /** Multiplier on all gains while under 35 % HP (risk reward). */
  lowHpGainMul: number;
  /** Gauge fraction kept on death. */
  keepOnDeath: number;
}

export const OVERDRIVE: OverdriveConfig = {
  duration: 7,
  speedMul: 1.22,
  fireRateMul: 1.3,
  dashCooldownMul: 0.35,
  abilityCooldownMul: 0.5,
  activationRadius: 3,
  activationKnockback: 9,
  gainKill: 16,
  gainAssist: 6,
  gainPerfectDodge: 6,
  gainCell: 8,
  lowHpGainMul: 1.5,
  keepOnDeath: 0.35,
};

export interface MatchConfig {
  duration: number;
  introDuration: number;
  maxHp: number;
  respawnDelay: number;
  spawnInvuln: number;
  regenDelay: number;
  regenRate: number;
  assistWindow: number;
  /** Environmental kills credit the last attacker within this window. */
  creditWindow: number;
  killBase: number;
  /** Share of the victim's unsecured value transferred to the killer. */
  killCarryShare: number;
  /** Share of the victim's unsecured value dropped as shards. */
  dropCarryShare: number;
  assistBase: number;
  assistCarryShare: number;
  cellValue: number;
  /** Fraction of unsecured value banked by survivors at the buzzer. */
  survivorBankShare: number;
  extractionStart: number;
  extractionTime: number;
  extractionRadius: number;
  /** Progress lost (seconds) per hit taken while extracting. */
  extractionHitSetback: number;
  extractionZonesOpen: number;
  extractionCooldown: number;
  /** Banking bonus per threat level at extraction time. */
  extractionThreatBonus: number;
  /** Final-call window (seconds remaining) — all pads open, faster extraction. */
  finalCallAt: number;
  finalCallExtractionTime: number;
  /** Damage bonus per threat level of difference when hitting a higher-threat target. */
  underdogPerLevel: number;
  underdogCap: number;
  revealInterval: number;
  revealDuration: number;
}

export const MATCH: MatchConfig = {
  duration: 180,
  introDuration: 3,
  maxHp: 100,
  respawnDelay: 3,
  spawnInvuln: 2,
  regenDelay: 4,
  regenRate: 14,
  assistWindow: 5,
  creditWindow: 5,
  killBase: 100,
  killCarryShare: 0.5,
  dropCarryShare: 0.25,
  assistBase: 30,
  assistCarryShare: 0.1,
  cellValue: 10,
  survivorBankShare: 0.25,
  extractionStart: 60,
  extractionTime: 3,
  extractionRadius: 2,
  extractionHitSetback: 0.6,
  extractionZonesOpen: 2,
  extractionCooldown: 16,
  extractionThreatBonus: 0.1,
  finalCallAt: 30,
  finalCallExtractionTime: 2,
  underdogPerLevel: 0.06,
  underdogCap: 0.24,
  revealInterval: 5,
  revealDuration: 1.6,
};

export interface WorldConfig {
  tickRate: number;
  match: MatchConfig;
  movement: MovementConfig;
  overdrive: OverdriveConfig;
}

export function defaultWorldConfig(): WorldConfig {
  return {
    tickRate: 60,
    match: { ...MATCH },
    movement: { ...MOVEMENT },
    overdrive: { ...OVERDRIVE },
  };
}
