/**
 * Privacy-respecting telemetry. In this build it is strictly local
 * (device storage, opt-out in settings) and contains no personal data:
 * gameplay aggregates + performance samples only. The same records are
 * what a future opt-in balance pipeline would receive (docs/TDD.md §Analytics).
 */
import type { MatchResult } from '../sim/results';
import { load, remove, save } from './storage';
import { settings } from './settings';

export interface TelemetryRecord {
  at: number;
  mode: string;
  duration: number;
  timeToFirstKill: number;
  totalKills: number;
  extractionRate: number;
  killsBySource: Record<string, number>;
  playerPlace: number;
  playerKills: number;
  playerDeaths: number;
  playerExtractions: number;
  fpsAvg: number;
  fpsP5: number;
  quality: string;
  renderScale: number;
  tutorialStep?: string;
}

const KEY = 'overdrive.telemetry.v1';
const MAX = 40;

export function recordMatch(result: MatchResult, playerId: number, perf: { fpsAvg: number; fpsP5: number; renderScale: number }, mode: string): void {
  if (!settings.value.telemetry) return;
  const row = result.ranking.find((r) => r.id === playerId);
  const rec: TelemetryRecord = {
    at: Date.now(),
    mode,
    duration: result.telemetry.duration,
    timeToFirstKill: result.telemetry.timeToFirstKill,
    totalKills: result.telemetry.totalKills,
    extractionRate: result.telemetry.extractionRate,
    killsBySource: result.telemetry.killsBySource,
    playerPlace: row?.place ?? -1,
    playerKills: row?.kills ?? 0,
    playerDeaths: row?.deaths ?? 0,
    playerExtractions: row?.extractions ?? 0,
    fpsAvg: Math.round(perf.fpsAvg),
    fpsP5: Math.round(perf.fpsP5),
    quality: settings.value.quality,
    renderScale: perf.renderScale,
  };
  const list = load<TelemetryRecord[]>(KEY, []);
  list.push(rec);
  save(KEY, list.slice(-MAX));
}

export function recordTutorial(step: string): void {
  if (!settings.value.telemetry) return;
  const list = load<{ at: number; step: string }[]>(`${KEY}.tutorial`, []);
  list.push({ at: Date.now(), step });
  save(`${KEY}.tutorial`, list.slice(-60));
}

export function telemetryRecords(): TelemetryRecord[] {
  return load<TelemetryRecord[]>(KEY, []);
}

export function clearTelemetry(): void {
  remove(KEY);
  remove(`${KEY}.tutorial`);
}
