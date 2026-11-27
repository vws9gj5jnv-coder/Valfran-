/**
 * Maps simulation events to sound, haptics and adaptive-music intensity for
 * the local player. Remote actions are spatialised and attenuated.
 */
import { audio } from '../audio/engine';
import type { SfxId } from '../audio/sfx';
import { haptic } from '../services/haptics';
import type { SimEvent } from '../sim/types';
import type { World } from '../sim/world';

export class Feedback {
  private meId: number;
  private charging = false;
  private nextTick = 0;

  constructor(meId: number) {
    this.meId = meId;
  }

  handle(e: SimEvent, w: World): void {
    const me = this.meId;
    const at = (x: number, y: number, volume = 1) => ({ x, y, volume });
    const p = (id: number) => w.players[id];
    switch (e.t) {
      case 'shot': {
        const id: SfxId = e.weapon === 'shock' ? 'shock' : 'vortex';
        if (e.p === me) {
          audio.play(id, { volume: 0.9 });
          if (e.weapon === 'shock') haptic('heavy');
          else haptic('shot');
        } else audio.play(id, at(e.x, e.y, 0.8));
        break;
      }
      case 'chargeStart':
        if (e.p === me) {
          audio.startLoop('rail', 'railCharge');
          this.charging = true;
        }
        break;
      case 'rail':
        if (e.p === me) {
          audio.stopLoop('rail');
          this.charging = false;
          audio.play(e.perfect ? 'railPerfect' : 'rail');
          haptic('heavy');
        } else audio.play('rail', at(e.x0, e.y0, 0.85));
        break;
      case 'hit':
        if (e.attacker === me && e.target !== me) audio.play(e.crit ? 'critTick' : 'hitTick');
        if (e.target === me) {
          audio.play('hurt', { volume: Math.min(1, 0.5 + e.amount / 40) });
          haptic('hit');
        }
        break;
      case 'blocked':
        audio.play('block', at(e.x, e.y));
        break;
      case 'dash': {
        const id: SfxId = e.surge ? 'surge' : 'dash';
        if (e.p === me) {
          audio.play(id);
          haptic('dash');
        } else audio.play(id, at(e.x, e.y, 0.7));
        break;
      }
      case 'dashReady':
        if (e.p === me) audio.play('dashReady');
        break;
      case 'perfectDodge':
        if (e.p === me) audio.play('perfectDodge');
        break;
      case 'kill':
        if (e.killer === me) {
          audio.play('kill', { rate: 1 + Math.min(0.3, (p(me)?.multi ?? 1) * 0.06 - 0.06) });
          haptic('kill');
        } else if (e.victim !== me) audio.play('kill', at(e.x, e.y, 0.35));
        if (e.victim === me) {
          audio.play('death');
          audio.stopLoop('rail');
        }
        break;
      case 'explosion': {
        audio.play('explosion', at(e.x, e.y));
        const m = p(me);
        if (m && Math.hypot(m.x - e.x, m.y - e.y) < 8) haptic('heavy');
        break;
      }
      case 'crateBroken':
        audio.play('crate', at(e.x, e.y));
        break;
      case 'barrelFuse': {
        const b = w.barrels[e.id];
        if (b) audio.play('fuse', at(b.x, b.y));
        break;
      }
      case 'overdriveReady':
        if (e.p === me) audio.play('odReady');
        break;
      case 'overdriveStart':
        if (e.p === me) {
          audio.play('odStart');
          haptic('overdrive');
        } else audio.play('odStart', at(e.x, e.y, 0.55));
        break;
      case 'overdriveEnd':
        if (e.p === me) audio.play('odEnd');
        break;
      case 'threatUp':
        if (e.p === me) audio.play('threatUp', { voice: true });
        break;
      case 'extractStart':
        if (e.p === me) {
          audio.play('extractTick');
          this.nextTick = w.time + 0.5;
        }
        break;
      case 'extractDone':
        if (e.p === me) {
          audio.play('extractDone', { voice: true });
          haptic('extract');
        } else {
          const pad = w.pads[e.pad];
          if (pad) audio.play('padOpen', at(pad.x, pad.y, 0.5));
        }
        break;
      case 'padOpen':
        audio.play('padOpen', { volume: 0.5 });
        break;
      case 'pickup':
        if (e.p === me) audio.play(e.kind === 'core' ? 'core' : 'pickup');
        break;
      case 'dynamicEvent':
        if (e.phase === 'end') break;
        if (e.id === 'finalCall' || e.id === 'overload' || e.id === 'bountyReveal' || (e.id === 'core' && e.phase === 'warn')) audio.play('alarm', { voice: true });
        else if (e.id === 'breach') audio.play('door', { volume: 1 });
        else if (e.id === 'extractionOnline') audio.play('padOpen', { voice: true });
        else if (e.id === 'core') audio.play('core', { voice: true, volume: 0.7 });
        break;
      case 'hazard': {
        const h = w.hazards[e.id];
        if (!h) break;
        const cx = (h.minX + h.maxX) / 2;
        const cy = (h.minY + h.maxY) / 2;
        if (e.state === 'warn') audio.play('hazardWarn', at(cx, cy));
        if (e.state === 'active') audio.play('zap', at(cx, cy));
        break;
      }
      case 'door': {
        const d = w.doors[e.id];
        if (d) audio.play('door', at((d.minX + d.maxX) / 2, (d.minY + d.maxY) / 2, 0.6));
        break;
      }
      case 'overheat':
        if (e.p === me) audio.play('overheat');
        break;
      case 'countdown':
        if (e.n > 0) audio.play('beep', { voice: true });
        break;
      case 'phase':
        if (e.phase === 'live') audio.play('go', { voice: true });
        break;
      case 'respawn':
        if (e.p === me) audio.play('respawn');
        break;
      case 'ability': {
        const id: SfxId | null = e.ability === 'repulse' ? 'repulse' : e.ability === 'aegis' ? 'aegis' : null;
        if (id) audio.play(id, e.p === me ? {} : at(e.x, e.y, 0.8));
        if (e.p === me) haptic('light');
        break;
      }
      case 'weaponSwap':
        if (e.p === me) audio.play('swap');
        break;
      default:
        break;
    }
  }

  /** Per-frame: listener, extraction tension ticks, charge loop safety, music intensity. */
  update(w: World): void {
    const me = w.players[this.meId];
    if (!me) return;
    audio.setListener(me.x, me.y);
    if (this.charging && me.charge < 0) {
      audio.stopLoop('rail');
      this.charging = false;
    }
    if (me.extractPad >= 0 && w.time >= this.nextTick) {
      const need = w.finalCall ? w.cfg.match.finalCallExtractionTime : w.cfg.match.extractionTime;
      const k = Math.min(1, me.extractProgress / need);
      audio.play('extractTick', { rate: 1 + k * 0.8, volume: 0.6 + k * 0.4 });
      this.nextTick = w.time + 0.5 - k * 0.3;
    }
    let level = 1;
    if (w.phase === 'intro') level = 0;
    const anyRevealed = w.players.some((p) => p.id !== this.meId && w.isRevealed(p));
    if (me.threat >= 2 || anyRevealed || me.overdriveTimer > 0 || w.matchTime > 45) level = 2;
    if (w.finalCall || me.threat >= 4) level = 3;
    if ((me.extractPad >= 0 && me.carried > 150) || w.timeLeft < 12) level = 4;
    audio.musicIntensity(level);
  }
}
