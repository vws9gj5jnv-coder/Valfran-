/**
 * End-of-match ranking, awards and telemetry summary. Computed once by the
 * authoritative world (World.finish) — the client never computes its own rewards.
 */
import type { Highlight } from './types';
import type { World } from './world';

export type AwardType = 'hunter' | 'bounty' | 'accuracy' | 'survivor' | 'extraction' | 'giantSlayer';

export interface RankingRow {
  id: number;
  name: string;
  isBot: boolean;
  character: string;
  place: number;
  secured: number;
  survivorBank: number;
  kills: number;
  deaths: number;
  assists: number;
  damage: number;
  accuracy: number;
  extractions: number;
  bestExtraction: number;
  maxBounty: number;
  maxThreat: number;
  longestLife: number;
  perfectDodges: number;
  xp: number;
}

export interface Award {
  type: AwardType;
  player: number;
  value: number;
}

export interface MatchTelemetry {
  duration: number;
  totalKills: number;
  timeToFirstKill: number;
  extractions: number;
  /** Fraction of players who extracted at least once. */
  extractionRate: number;
  killsBySource: Record<string, number>;
  maxThreatHistogram: number[];
  averageKills: number;
}

export interface MatchResult {
  matchId: string;
  seed: number;
  ranking: RankingRow[];
  awards: Award[];
  highlights: Highlight[];
  telemetry: MatchTelemetry;
}

/** Match XP formula (server-side in multiplayer). Never negative, always rewards participation. */
export function computeXp(r: Omit<RankingRow, 'xp' | 'place'>, place: number, players: number): number {
  const placement = Math.max(0, players - place) * 6;
  return Math.round(60 + placement + r.kills * 18 + r.assists * 8 + r.extractions * 30 + Math.min(150, r.secured * 0.08) + r.perfectDodges * 3);
}

export function buildResult(w: World, survivorBank: number[]): MatchResult {
  const rows = w.players.map((p) => {
    const s = p.stats;
    return {
      id: p.id,
      name: p.name,
      isBot: p.isBot,
      character: p.character,
      place: 0,
      secured: p.secured,
      survivorBank: survivorBank[p.id] ?? 0,
      kills: s.kills,
      deaths: s.deaths,
      assists: s.assists,
      damage: Math.round(s.damageDealt),
      accuracy: s.shotsFired > 0 ? s.shotsHit / s.shotsFired : 0,
      extractions: s.extractions,
      bestExtraction: s.bestExtraction,
      maxBounty: s.maxBounty,
      maxThreat: s.maxThreat,
      longestLife: s.longestLife,
      perfectDodges: s.perfectDodges,
      xp: 0,
    };
  });
  rows.sort((a, b) => b.secured - a.secured || b.kills - a.kills || a.deaths - b.deaths || a.id - b.id);
  rows.forEach((r, i) => {
    r.place = i + 1;
    r.xp = computeXp(r, r.place, rows.length);
  });

  const awards: Award[] = [];
  const best = (type: AwardType, value: (r: RankingRow) => number, min: number, eligible: (r: RankingRow) => boolean = () => true) => {
    let top: RankingRow | null = null;
    for (const r of rows) if (eligible(r) && value(r) >= min && (!top || value(r) > value(top))) top = r;
    if (top) awards.push({ type, player: top.id, value: value(top) });
  };
  best('hunter', (r) => r.kills, 1);
  best('bounty', (r) => r.maxBounty, 150);
  best('accuracy', (r) => r.accuracy, 0.2, (r) => (w.players[r.id]?.stats.shotsFired ?? 0) >= 25);
  best('survivor', (r) => r.longestLife, 30);
  best('extraction', (r) => r.bestExtraction, 1);
  best('giantSlayer', (r) => w.players[r.id]!.stats.giantSlayer, 1);

  const killsBySource: Record<string, number> = {};
  let firstKill = -1;
  let totalKills = 0;
  let extractions = 0;
  let extracted = 0;
  const hist = [0, 0, 0, 0, 0, 0];
  for (const p of w.players) {
    totalKills += p.stats.kills;
    extractions += p.stats.extractions;
    if (p.stats.extractions > 0) extracted++;
    hist[p.stats.maxThreat] = (hist[p.stats.maxThreat] ?? 0) + 1;
    if (p.stats.firstKillAt >= 0 && (firstKill < 0 || p.stats.firstKillAt < firstKill)) firstKill = p.stats.firstKillAt;
  }
  for (const k of w.killLog) killsBySource[k] = (killsBySource[k] ?? 0) + 1;

  return {
    matchId: w.matchId,
    seed: w.seed,
    ranking: rows,
    awards,
    highlights: w.highlights.slice(),
    telemetry: {
      duration: w.matchTime,
      totalKills,
      timeToFirstKill: firstKill,
      extractions,
      extractionRate: extracted / Math.max(1, w.players.length),
      killsBySource,
      maxThreatHistogram: hist,
      averageKills: totalKills / Math.max(1, w.players.length),
    },
  };
}
