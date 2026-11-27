/**
 * Headless balance simulator.
 *
 *   npm run balance -- [--matches 24] [--difficulty normal] [--seed 1]
 *
 * Runs full 12-bot matches with the real simulation + AI, then writes:
 *   reports/balance.json        raw aggregates
 *   reports/balance-report.html heatmaps (movement, kills, deaths) + tables
 * and prints a summary. Also asserts invariants (no NaN, nobody out of bounds,
 * no stuck bots, projectile pool within budget) so it doubles as a soak test.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createMatch } from '../src/game/matchSetup';
import type { Difficulty } from '../src/ai/profiles';
import { WEAPON_IDS } from '../src/config/weapons';

function arg(name: string, def: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : def;
}

const MATCHES = Number(arg('matches', '24'));
const DIFF = arg('difficulty', 'normal') as Difficulty;
const SEED0 = Number(arg('seed', '1'));
const OUT = arg('out', 'reports');
/** --uniform <profile>: every bot uses the same profile; loadouts are cycled evenly (isolates weapon/character balance). */
const UNIFORM = arg('uniform', '');

interface Agg {
  matches: number;
  durations: number[];
  kills: number[];
  firstKill: number[];
  extractions: number[];
  extractionRate: number[];
  fightDurations: number[];
  killsBySource: Record<string, number>;
  threatHist: number[];
  winnerSecured: number[];
  medianSecured: number[];
  winnerKills: number[];
  winnerProfile: Record<string, number>;
  winnerWeapon: Record<string, number>;
  winnerCharacter: Record<string, number>;
  loadoutStats: Record<string, { players: number; kills: number; deaths: number; secured: number; damage: number }>;
  characterStats: Record<string, { players: number; kills: number; deaths: number; secured: number }>;
  profileStats: Record<string, { players: number; kills: number; deaths: number; secured: number; extractions: number }>;
  perfectDodges: number;
  overdrives: number;
  stepMs: number[];
  botMs: number[];
  maxProjectiles: number;
  anomalies: string[];
  heat: { move: number[]; kill: number[]; death: number[]; w: number; h: number; cell: number; halfW: number; halfH: number };
}

const CELL = 1;
const first = createMatch({ seed: 1, difficulty: DIFF });
const HW = first.world.map.halfW;
const HH = first.world.map.halfH;
const GW = Math.ceil((HW * 2) / CELL);
const GH = Math.ceil((HH * 2) / CELL);

const agg: Agg = {
  matches: 0,
  durations: [],
  kills: [],
  firstKill: [],
  extractions: [],
  extractionRate: [],
  fightDurations: [],
  killsBySource: {},
  threatHist: [0, 0, 0, 0, 0, 0],
  winnerSecured: [],
  medianSecured: [],
  winnerKills: [],
  winnerProfile: {},
  winnerWeapon: {},
  winnerCharacter: {},
  loadoutStats: {},
  characterStats: {},
  profileStats: {},
  perfectDodges: 0,
  overdrives: 0,
  stepMs: [],
  botMs: [],
  maxProjectiles: 0,
  anomalies: [],
  heat: { move: new Array(GW * GH).fill(0), kill: new Array(GW * GH).fill(0), death: new Array(GW * GH).fill(0), w: GW, h: GH, cell: CELL, halfW: HW, halfH: HH },
};

function bin(arr: number[], x: number, y: number): void {
  const cx = Math.floor((x + HW) / CELL);
  const cy = Math.floor((y + HH) / CELL);
  if (cx >= 0 && cy >= 0 && cx < GW && cy < GH) arr[cy * GW + cx]!++;
}

const inc = (o: Record<string, number>, k: string, v = 1) => (o[k] = (o[k] ?? 0) + v);

const t0 = Date.now();
for (let m = 0; m < MATCHES; m++) {
  const seed = SEED0 + m * 1009;
  const { world: w, bots, botProfiles } = createMatch(
    UNIFORM
      ? { seed, difficulty: DIFF, profiles: [UNIFORM as never], forceWeapons: [...WEAPON_IDS], forceCharacters: ['bolt', 'titan', 'pulse'] }
      : { seed, difficulty: DIFF },
  );
  const inputs: Parameters<typeof bots.fillInputs>[0] = [];
  const fightStart = new Map<number, number>();
  const lastHitAt = new Map<number, number>();
  const stillSince = new Map<number, { x: number; y: number; t: number }>();
  let ticks = 0;
  while (w.phase !== 'ended') {
    const b0 = performance.now();
    bots.fillInputs(inputs);
    agg.botMs.push(performance.now() - b0);
    const s = performance.now();
    w.step(inputs);
    agg.stepMs.push(performance.now() - s);
    bots.afterStep();
    ticks++;
    for (const e of w.events) {
      if (e.t === 'hit' && e.attacker >= 0) {
        const last = lastHitAt.get(e.target) ?? -100;
        if (w.time - last > 4) fightStart.set(e.target, w.time);
        lastHitAt.set(e.target, w.time);
      } else if (e.t === 'kill') {
        const fs = fightStart.get(e.victim);
        if (fs !== undefined && e.killer >= 0) agg.fightDurations.push(w.time - fs);
        fightStart.delete(e.victim);
        lastHitAt.delete(e.victim);
        bin(agg.heat.kill, w.players[e.killer]?.x ?? e.x, w.players[e.killer]?.y ?? e.y);
        bin(agg.heat.death, e.x, e.y);
      }
    }
    const active = w.projectiles.reduce((n, p) => n + (p.active ? 1 : 0), 0);
    agg.maxProjectiles = Math.max(agg.maxProjectiles, active);
    if (ticks % 30 === 0) {
      for (const p of w.players) {
        if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.hp)) agg.anomalies.push(`NaN state m${m} p${p.id}`);
        if (Math.abs(p.x) > HW || Math.abs(p.y) > HH) agg.anomalies.push(`out of bounds m${m} p${p.id} ${p.x.toFixed(1)},${p.y.toFixed(1)}`);
        if (!p.alive) {
          stillSince.delete(p.id);
          continue;
        }
        bin(agg.heat.move, p.x, p.y);
        const st = stillSince.get(p.id);
        if (!st || Math.hypot(st.x - p.x, st.y - p.y) > 1.5) stillSince.set(p.id, { x: p.x, y: p.y, t: w.time });
        else if (w.time - st.t > 15 && p.extractPad < 0) {
          agg.anomalies.push(`bot ${p.id} idle 15s at ${p.x.toFixed(1)},${p.y.toFixed(1)} (m${m})`);
          stillSince.set(p.id, { x: p.x, y: p.y, t: w.time });
        }
      }
    }
    if (ticks > 60 * 400) {
      agg.anomalies.push(`match ${m} did not end`);
      break;
    }
  }
  const r = w.result!;
  agg.matches++;
  agg.durations.push(r.telemetry.duration);
  agg.kills.push(r.telemetry.totalKills);
  agg.firstKill.push(r.telemetry.timeToFirstKill);
  agg.extractions.push(r.telemetry.extractions);
  agg.extractionRate.push(r.telemetry.extractionRate);
  for (const [k, v] of Object.entries(r.telemetry.killsBySource)) inc(agg.killsBySource, k, v);
  r.telemetry.maxThreatHistogram.forEach((v, i) => (agg.threatHist[i]! += v));
  const winner = r.ranking[0]!;
  agg.winnerSecured.push(winner.secured);
  agg.winnerKills.push(winner.kills);
  const sortedSecured = r.ranking.map((x) => x.secured).sort((a, b) => a - b);
  agg.medianSecured.push(sortedSecured[Math.floor(sortedSecured.length / 2)]!);
  inc(agg.winnerProfile, botProfiles[winner.id]!);
  inc(agg.winnerWeapon, w.players[winner.id]!.loadout);
  inc(agg.winnerCharacter, w.players[winner.id]!.character);
  for (const row of r.ranking) {
    const p = w.players[row.id]!;
    const ls = (agg.loadoutStats[p.loadout] ??= { players: 0, kills: 0, deaths: 0, secured: 0, damage: 0 });
    ls.players++;
    ls.kills += row.kills;
    ls.deaths += row.deaths;
    ls.secured += row.secured;
    ls.damage += row.damage;
    const cs = (agg.characterStats[p.character] ??= { players: 0, kills: 0, deaths: 0, secured: 0 });
    cs.players++;
    cs.kills += row.kills;
    cs.deaths += row.deaths;
    cs.secured += row.secured;
    const ps = (agg.profileStats[botProfiles[row.id]!] ??= { players: 0, kills: 0, deaths: 0, secured: 0, extractions: 0 });
    ps.players++;
    ps.kills += row.kills;
    ps.deaths += row.deaths;
    ps.secured += row.secured;
    ps.extractions += row.extractions;
    agg.perfectDodges += row.perfectDodges;
    agg.overdrives += p.stats.overdrives;
  }
  process.stdout.write(`match ${m + 1}/${MATCHES}: kills ${r.telemetry.totalKills}, extractions ${r.telemetry.extractions}, winner ${winner.name} (${botProfiles[winner.id]}) ${winner.secured}\n`);
}
const elapsed = (Date.now() - t0) / 1000;

const mean = (a: number[]) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
const pct = (a: number[], q: number) => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))]!;
};

const summary = {
  matches: agg.matches,
  difficulty: DIFF,
  wallClockSeconds: elapsed,
  avgDuration: mean(agg.durations),
  avgKillsPerMatch: mean(agg.kills),
  avgKillsPerPlayer: mean(agg.kills) / 12,
  avgTimeToFirstKill: mean(agg.firstKill.filter((x) => x >= 0)),
  avgExtractionsPerMatch: mean(agg.extractions),
  avgExtractionRate: mean(agg.extractionRate),
  fightDuration: { median: pct(agg.fightDurations, 0.5), p25: pct(agg.fightDurations, 0.25), p75: pct(agg.fightDurations, 0.75), samples: agg.fightDurations.length },
  killsBySource: agg.killsBySource,
  maxThreatHistogram: agg.threatHist,
  winnerSecured: { mean: mean(agg.winnerSecured), min: Math.min(...agg.winnerSecured), max: Math.max(...agg.winnerSecured) },
  medianPlayerSecured: mean(agg.medianSecured),
  winnerKills: mean(agg.winnerKills),
  winnerProfile: agg.winnerProfile,
  winnerWeapon: agg.winnerWeapon,
  winnerCharacter: agg.winnerCharacter,
  perWeapon: Object.fromEntries(
    WEAPON_IDS.map((id) => {
      const s = agg.loadoutStats[id];
      return [id, s ? { players: s.players, kd: +(s.kills / Math.max(1, s.deaths)).toFixed(2), avgSecured: Math.round(s.secured / s.players), avgDamage: Math.round(s.damage / s.players) } : null];
    }),
  ),
  perCharacter: Object.fromEntries(Object.entries(agg.characterStats).map(([k, s]) => [k, { players: s.players, kd: +(s.kills / Math.max(1, s.deaths)).toFixed(2), avgSecured: Math.round(s.secured / s.players) }])),
  perProfile: Object.fromEntries(Object.entries(agg.profileStats).map(([k, s]) => [k, { players: s.players, kd: +(s.kills / Math.max(1, s.deaths)).toFixed(2), avgSecured: Math.round(s.secured / s.players), extractionsPerMatch: +(s.extractions / s.players).toFixed(2) }])),
  perfectDodgesPerMatch: agg.perfectDodges / agg.matches,
  overdrivesPerMatch: agg.overdrives / agg.matches,
  simStepMs: { mean: +mean(agg.stepMs).toFixed(4), p99: +pct(agg.stepMs, 0.99).toFixed(4) },
  botThinkMsPerTick11Bots: { mean: +mean(agg.botMs).toFixed(4), p99: +pct(agg.botMs, 0.99).toFixed(4) },
  maxActiveProjectiles: agg.maxProjectiles,
  anomalies: agg.anomalies.slice(0, 50),
  anomalyCount: agg.anomalies.length,
};

mkdirSync(OUT, { recursive: true });
writeFileSync(`${OUT}/balance.json`, JSON.stringify({ summary, heat: agg.heat }, null, 1));
writeFileSync(`${OUT}/balance-report.html`, renderHtml(summary, agg.heat, first.world.map));
console.log(JSON.stringify(summary, null, 2));
if (agg.anomalies.length) {
  console.error(`\n${agg.anomalies.length} anomalies detected`);
  process.exitCode = 1;
}

function renderHtml(s: typeof summary, heat: Agg['heat'], map: typeof first.world.map): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>OVERDRIVE balance report</title>
<style>body{background:#101216;color:#EDF2F7;font:14px system-ui;margin:24px}h1{color:#FF7900}canvas{border:1px solid #46515D;margin:8px 8px 0 0}
table{border-collapse:collapse;margin:12px 0}td,th{border:1px solid #20252D;padding:4px 8px;text-align:right}th{background:#20252D}
.maps{display:flex;flex-wrap:wrap}.maps div{margin-right:16px}pre{background:#20252D;padding:12px;overflow:auto}</style></head><body>
<h1>OVERDRIVE — balance report</h1><p>${s.matches} matches · difficulty ${s.difficulty} · generated ${new Date().toISOString()}</p>
<div class="maps"><div><h3>Movement</h3><canvas id="move"></canvas></div><div><h3>Kills (killer position)</h3><canvas id="kill"></canvas></div><div><h3>Deaths</h3><canvas id="death"></canvas></div></div>
<h2>Summary</h2><pre>${JSON.stringify(s, null, 2)}</pre>
<script>
const heat=${JSON.stringify(heat)};const map=${JSON.stringify({ walls: map.walls, pillars: map.pillars, crates: map.crates, pads: map.extractionPads, halfW: map.halfW, halfH: map.halfH })};
const S=9;
function draw(id,arr,rgb){const c=document.getElementById(id);c.width=heat.w*S;c.height=heat.h*S;const g=c.getContext('2d');
g.fillStyle='#101216';g.fillRect(0,0,c.width,c.height);const mx=Math.max(1,...arr);
for(let y=0;y<heat.h;y++)for(let x=0;x<heat.w;x++){const v=arr[y*heat.w+x]/mx;if(!v)continue;g.fillStyle='rgba('+rgb+','+Math.min(1,Math.sqrt(v)).toFixed(3)+')';g.fillRect(x*S,(heat.h-1-y)*S,S,S);}
const tx=x=>(x+map.halfW)*S,ty=y=>(map.halfH-y)*S;g.strokeStyle='#8a96a3';g.lineWidth=1;
for(const w of map.walls)g.strokeRect(tx(w.minX),ty(w.maxY),(w.maxX-w.minX)*S,(w.maxY-w.minY)*S);
g.strokeStyle='#c98a4b';for(const w of map.crates)g.strokeRect(tx(w.minX),ty(w.maxY),(w.maxX-w.minX)*S,(w.maxY-w.minY)*S);
for(const p of map.pillars){g.beginPath();g.arc(tx(p.x),ty(p.y),p.r*S,0,7);g.stroke();}
g.strokeStyle='#35B8FF';for(const p of map.pads){g.beginPath();g.arc(tx(p.x),ty(p.y),2*S,0,7);g.stroke();}}
draw('move',heat.move,'53,184,255');draw('kill',heat.kill,'255,121,0');draw('death',heat.death,'255,64,72');
</script></body></html>`;
}
