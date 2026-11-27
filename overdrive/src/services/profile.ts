/**
 * Local player profile and progression. In this offline build the profile
 * lives on the device; the backend design (docs/TDD.md §Backend) moves the
 * same operations server-side, where rewards are granted authoritatively.
 *
 * Rewards are idempotent: a match id is applied at most once, so a reload
 * or a double "results" event can never duplicate XP.
 */
import type { MatchResult } from '../sim/results';
import { load, remove, save } from './storage';

export interface MatchSummary {
  id: string;
  at: number;
  place: number;
  players: number;
  secured: number;
  kills: number;
  deaths: number;
  extractions: number;
  xp: number;
  character: string;
  weapon: string;
}

export interface Profile {
  version: 1;
  level: number;
  xp: number;
  matches: number;
  wins: number;
  top3: number;
  kills: number;
  deaths: number;
  extractions: number;
  bestBounty: number;
  bestSecured: number;
  recent: MatchSummary[];
  applied: string[];
}

const KEY = 'overdrive.profile.v1';

export function xpForLevel(level: number): number {
  return 400 + (level - 1) * 120;
}

function blank(): Profile {
  return { version: 1, level: 1, xp: 0, matches: 0, wins: 0, top3: 0, kills: 0, deaths: 0, extractions: 0, bestBounty: 0, bestSecured: 0, recent: [], applied: [] };
}

class ProfileStore {
  private p: Profile;

  constructor() {
    this.p = { ...blank(), ...load<Partial<Profile>>(KEY, {}) };
  }

  get value(): Profile {
    return this.p;
  }

  /** Applies a finished match once. Returns level-up info, or null if already applied. */
  applyMatch(result: MatchResult, playerId: number, weapon: string): { xp: number; levelsGained: number; newBestSecured: boolean; newBestBounty: boolean } | null {
    if (this.p.applied.includes(result.matchId)) return null;
    const row = result.ranking.find((r) => r.id === playerId);
    if (!row) return null;
    const p = this.p;
    p.applied = [...p.applied.slice(-49), result.matchId];
    p.matches++;
    if (row.place === 1) p.wins++;
    if (row.place <= 3) p.top3++;
    p.kills += row.kills;
    p.deaths += row.deaths;
    p.extractions += row.extractions;
    const newBestSecured = row.secured > p.bestSecured;
    const newBestBounty = row.maxBounty > p.bestBounty;
    p.bestSecured = Math.max(p.bestSecured, row.secured);
    p.bestBounty = Math.max(p.bestBounty, row.maxBounty);
    p.xp += row.xp;
    let levelsGained = 0;
    while (p.xp >= xpForLevel(p.level)) {
      p.xp -= xpForLevel(p.level);
      p.level++;
      levelsGained++;
    }
    p.recent = [
      { id: result.matchId, at: Date.now(), place: row.place, players: result.ranking.length, secured: row.secured, kills: row.kills, deaths: row.deaths, extractions: row.extractions, xp: row.xp, character: row.character, weapon },
      ...p.recent,
    ].slice(0, 10);
    save(KEY, p);
    return { xp: row.xp, levelsGained, newBestSecured, newBestBounty };
  }

  reset(): void {
    this.p = blank();
    remove(KEY);
  }
}

export const profile = new ProfileStore();
