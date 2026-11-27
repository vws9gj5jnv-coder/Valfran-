/**
 * In-match HUD (DOM overlay). Shows only what matters (brief §22):
 * clock / players / top bounty, your secured & at-risk value with threat
 * tier, kill feed, event banners, short notifications, over-head bars,
 * damage numbers, off-screen indicators, extraction status, low-HP and
 * hit-direction cues. Writes are diffed to avoid layout churn.
 */
import { THREAT_LEVELS } from '../config/balance';
import { WEAPONS } from '../config/weapons';
import { fmtNumber, t, type I18nKey } from '../i18n';
import type { SimEvent } from '../sim/types';
import type { World } from '../sim/world';
import { settings, threatColors } from '../services/settings';
import { el, fmtTime, setText } from './dom';
import { extractionDuration } from '../sim/objectives';

interface Projector {
  project(x: number, y: number, h: number, out: { x: number; y: number; visible: boolean }): void;
}

interface Label {
  root: HTMLElement;
  name: HTMLElement;
  bar: HTMLElement;
  fill: HTMLElement;
  chev: HTMLElement;
  bounty: HTMLElement;
  lastHp: number;
}

interface FloatNum {
  el: HTMLElement;
  x: number;
  y: number;
  t: number;
  active: boolean;
}

const pt = { x: 0, y: 0, visible: false };

export class Hud {
  readonly root: HTMLElement;
  private readonly secured: HTMLElement;
  private readonly risk: HTMLElement;
  private readonly threatBadge: HTMLElement;
  private readonly threatName: HTMLElement;
  private readonly clock: HTMLElement;
  private readonly sub: HTMLElement;
  private readonly feed: HTMLElement;
  private readonly banner: HTMLElement;
  private readonly center: HTMLElement;
  private readonly notifs: HTMLElement;
  private readonly extract: HTMLElement;
  private readonly extractBar: HTMLElement;
  private readonly extractText: HTMLElement;
  private readonly respawn: HTMLElement;
  private readonly labels: Label[] = [];
  private readonly numbers: FloatNum[] = [];
  private readonly edgeLayer: HTMLElement;
  private readonly edges: HTMLElement[] = [];
  private readonly vignette: HTMLElement;
  private readonly hitLayer: HTMLElement;
  private readonly fps: HTMLElement;
  private readonly keys: HTMLElement;
  readonly pauseBtn: HTMLButtonElement;
  private bannerUntil = 0;
  private centerUntil = 0;
  private damageFlash = 0;
  private frames = 0;
  private fpsAcc = 0;
  private time = 0;
  private hintShown = false;
  private world: World | null = null;
  private meId = -1;
  training = false;

  constructor(parent: HTMLElement) {
    this.root = el('div', 'hud');
    this.root.innerHTML = `
      <div class="hud-top">
        <div class="hud-score">
          <div class="threat-badge"><span class="tb-icon"></span><span class="tb-name"></span></div>
          <div class="score-row secured"><span class="lbl"></span><b>0</b></div>
          <div class="score-row risk"><span class="lbl"></span><b>0</b></div>
        </div>
        <div class="hud-clock"><div class="time">3:00</div><div class="sub"></div></div>
        <div class="hud-right"><button class="ui-interactive pause-btn" aria-label="pause"><span></span><span></span></button><div class="feed"></div></div>
      </div>
      <div class="hud-banner"></div>
      <div class="hud-center"></div>
      <div class="hud-notifs"></div>
      <div class="hud-extract"><div class="ex-text"></div><div class="ex-bar"><i></i></div></div>
      <div class="hud-respawn"></div>
      <div class="hud-labels"></div>
      <div class="hud-numbers"></div>
      <div class="hud-edges"></div>
      <div class="hud-vignette"></div>
      <div class="hud-hits"></div>
      <div class="hud-fps"></div>
      <div class="hud-keys"></div>`;
    parent.appendChild(this.root);
    const q = <T extends HTMLElement>(s: string) => this.root.querySelector(s) as T;
    this.secured = q('.secured b');
    this.risk = q('.risk b');
    q('.secured .lbl').textContent = t('hud.secured');
    q('.risk .lbl').textContent = t('hud.atRisk');
    this.threatBadge = q('.threat-badge');
    this.threatName = q('.tb-name');
    this.clock = q('.hud-clock .time');
    this.sub = q('.hud-clock .sub');
    this.feed = q('.feed');
    this.banner = q('.hud-banner');
    this.center = q('.hud-center');
    this.notifs = q('.hud-notifs');
    this.extract = q('.hud-extract');
    this.extractText = q('.ex-text');
    this.extractBar = q('.ex-bar i');
    this.respawn = q('.hud-respawn');
    this.edgeLayer = q('.hud-edges');
    this.vignette = q('.hud-vignette');
    this.hitLayer = q('.hud-hits');
    this.fps = q('.hud-fps');
    this.keys = q('.hud-keys');
    this.keys.textContent = t('hud.keys');
    this.pauseBtn = q('.pause-btn');
    const numLayer = q('.hud-numbers');
    for (let i = 0; i < 28; i++) {
      const n = el('div', 'dmg');
      numLayer.appendChild(n);
      this.numbers.push({ el: n, x: 0, y: 0, t: 0, active: false });
    }
  }

  attach(world: World, meId: number): void {
    this.world = world;
    this.meId = meId;
    const layer = this.root.querySelector('.hud-labels') as HTMLElement;
    layer.innerHTML = '';
    this.labels.length = 0;
    const colors = threatColors(settings.value.colorblind);
    this.root.style.setProperty('--enemy', colors.enemyCss);
    this.root.style.setProperty('--ally', colors.allyCss);
    for (const p of world.players) {
      const root = el('div', p.id === meId ? 'label me' : 'label');
      const name = el('div', 'l-name');
      name.innerHTML = '';
      name.append(el('span', 'nm', p.id === meId ? t('hud.you') : p.name));
      if (p.isBot) name.append(el('span', 'bot', t('hud.bot')));
      const chev = el('span', 'chev');
      const bounty = el('span', 'l-bounty');
      name.prepend(chev);
      const bar = el('div', 'l-bar');
      const fill = el('i');
      bar.appendChild(fill);
      root.append(name, bounty, bar);
      layer.appendChild(root);
      this.labels.push({ root, name, bar, fill, chev, bounty, lastHp: -1 });
    }
    this.feed.innerHTML = '';
    this.notifs.innerHTML = '';
    this.respawn.classList.remove('show');
    this.hintShown = false;
  }

  setTouch(touch: boolean): void {
    this.keys.style.display = touch ? 'none' : '';
  }

  // ------------------------------------------------------------------ events
  handle(e: SimEvent, w: World): void {
    const me = this.meId;
    const name = (id: number) => (id === me ? t('hud.you') : w.players[id]?.name ?? '?');
    switch (e.t) {
      case 'countdown':
        if (e.n > 0) this.bigCenter(String(e.n), 'count', 0.9);
        break;
      case 'phase':
        if (e.phase === 'live') this.bigCenter(t('hud.go'), 'go', 0.8);
        break;
      case 'hit':
        if (e.attacker === me && e.target !== me) this.damageNumber(e.x, e.y, e.amount, e.crit);
        if (e.target === me) {
          this.damageFlash = Math.min(1, this.damageFlash + 0.35 + e.amount / 80);
          if (e.attacker >= 0) this.hitDirection(w, e.attacker);
        }
        break;
      case 'kill': {
        this.feedEntry(e.killer >= 0 ? name(e.killer) : '', name(e.victim), e.source, e.killer === me, e.victim === me);
        if (e.killer === me) {
          this.notify(`${t('hud.eliminated')} ${w.players[e.victim]?.name ?? ''}`, `+${fmtNumber(e.bounty)}`, 'kill');
          const k = w.players[me]!;
          if (k.multi >= 2) this.bigCenter(t(k.multi >= 4 ? 'hud.multi4' : k.multi === 3 ? 'hud.multi3' : 'hud.multi2'), 'multi', 1.1);
        }
        if (e.victim === me && w.players[me]?.carried === 0) {
          /* lost value is shown in the respawn panel */
        }
        break;
      }
      case 'assist':
        if (e.p === me) this.notify(t('hud.assist'), `+${fmtNumber(e.value)}`, 'assist');
        break;
      case 'perfectDodge':
        if (e.p === me) this.notify(t('hud.perfectDodge'), '', 'dodge');
        break;
      case 'overdriveReady':
        if (e.p === me) this.notify(t('hud.odReady'), '', 'od');
        break;
      case 'overdriveStart':
        if (e.p === me) this.bigCenter(t('hud.overdrive'), 'od', 1);
        break;
      case 'overheat':
        if (e.p === me) this.notify(t('hud.overheat'), '', 'warn');
        break;
      case 'threatUp': {
        const p = w.players[e.p]!;
        if (e.p === me) this.bigCenter(t(THREAT_LEVELS[e.level]!.nameKey as I18nKey), `threat t${e.level}`, 1.2);
        else if (e.level >= 4) this.showBanner(t('hud.wanted', { name: p.name }), 'wanted');
        if (e.p === me && e.level >= 4) this.notify(t('hud.revealed'), '', 'warn');
        break;
      }
      case 'extractDone':
        if (e.p === me) this.bigCenter(t('hud.secureGain', { n: fmtNumber(e.amount) }), 'secure', 1.4);
        break;
      case 'pickup':
        if (e.p === me && e.kind !== 'cell') this.notify('', `+${fmtNumber(e.value)}`, 'pickup');
        break;
      case 'weaponSwap':
        if (e.p === me) this.notify(t(WEAPONS[e.weapon].nameKey as I18nKey), '', 'swap');
        break;
      case 'dynamicEvent': {
        if (e.phase === 'end' && e.id === 'core' && e.x !== undefined) {
          this.showBanner(t('event.coreTaken'), 'core');
          break;
        }
        if (e.phase === 'end') break;
        const map: Record<string, [I18nKey, string]> = {
          core: [e.phase === 'warn' ? 'event.coreWarn' : 'event.core', 'core'],
          bountyReveal: ['event.bountyReveal', 'wanted'],
          breach: ['event.breach', 'info'],
          overload: ['event.overload', 'warn'],
          extractionOnline: ['event.extractionOnline', 'extract'],
          finalCall: ['event.finalCall', 'final'],
        };
        const m = map[e.id];
        if (m && !(this.training && e.id === 'extractionOnline')) this.showBanner(t(m[0]), m[1]);
        break;
      }
      default:
        break;
    }
  }

  private bigCenter(text: string, cls: string, dur: number): void {
    this.center.className = `hud-center show ${cls}`;
    this.center.textContent = text;
    // Restart the CSS animation.
    void this.center.offsetWidth;
    this.center.classList.add('anim');
    this.centerUntil = this.time + dur;
  }

  private showBanner(text: string, cls: string): void {
    this.banner.className = `hud-banner show ${cls}`;
    this.banner.textContent = text;
    this.bannerUntil = this.time + (cls === 'final' ? 4 : 3);
  }

  private notify(title: string, value: string, cls: string): void {
    const n = el('div', `notif ${cls}`);
    if (title) n.append(el('span', 'n-t', title));
    if (value) n.append(el('b', 'n-v', value));
    this.notifs.prepend(n);
    while (this.notifs.children.length > 4) this.notifs.lastChild?.remove();
    window.setTimeout(() => n.classList.add('out'), 1500);
    window.setTimeout(() => n.remove(), 1900);
  }

  private feedEntry(killer: string, victim: string, source: string, mine: boolean, meDied: boolean): void {
    const row = el('div', `feed-row${mine ? ' mine' : ''}${meDied ? ' died' : ''}`);
    if (killer) row.append(el('span', 'k', killer));
    row.append(el('span', `w w-${source}`, source === 'vortex' || source === 'shock' || source === 'rail' ? t(WEAPONS[source].nameKey as I18nKey) : '✷'));
    row.append(el('span', 'v', victim));
    this.feed.prepend(row);
    while (this.feed.children.length > 4) this.feed.lastChild?.remove();
    window.setTimeout(() => row.classList.add('out'), 5000);
    window.setTimeout(() => row.remove(), 5500);
  }

  private damageNumber(x: number, y: number, amount: number, crit: boolean): void {
    let n = this.numbers.find((d) => !d.active);
    if (!n) n = this.numbers.reduce((a, b) => (a.t < b.t ? a : b));
    n.active = true;
    n.x = x + (Math.random() - 0.5) * 0.6;
    n.y = y;
    n.t = this.time;
    n.el.textContent = String(amount);
    n.el.className = crit ? 'dmg show crit' : 'dmg show';
  }

  private hitDirection(w: World, attacker: number): void {
    const me = w.players[this.meId];
    const a = w.players[attacker];
    if (!me || !a) return;
    const ang = Math.atan2(-(a.y - me.y), a.x - me.x); // screen space: +y down
    const arc = el('div', 'hit-arc');
    arc.style.transform = `translate(-50%, -50%) rotate(${ang}rad)`;
    this.hitLayer.appendChild(arc);
    window.setTimeout(() => arc.remove(), 700);
  }

  // ------------------------------------------------------------------ per frame
  update(dt: number, proj: Projector, perf: { calls: number; scale: number }, alpha = 1): void {
    const w = this.world;
    if (!w) return;
    this.time += dt;
    const me = w.players[this.meId];
    // Clock / players / top bounty.
    if (this.training) setText(this.clock, t('train.title'));
    else setText(this.clock, fmtTime(w.phase === 'intro' ? w.cfg.match.duration : w.timeLeft));
    this.clock.classList.toggle('final', w.finalCall);
    const top = w.topBounty();
    const alive = w.players.filter((p) => p.alive).length;
    setText(this.sub, `${alive} ${t('hud.players')} · ${t('hud.topBounty')} ${fmtNumber(top.bounty)}${top.player ? ` · ${top.player.id === this.meId ? t('hud.you') : top.player.name}` : ''}`);

    // Score.
    if (me) {
      setText(this.secured, fmtNumber(me.secured));
      setText(this.risk, fmtNumber(me.carried));
      this.risk.parentElement!.classList.toggle('hot', me.carried > 0);
      this.risk.parentElement!.classList.toggle('final', w.finalCall && me.carried > 0);
      this.threatBadge.dataset.level = String(me.threat);
      setText(this.threatName, t(THREAT_LEVELS[me.threat]!.nameKey as I18nKey));
    }

    // Banners / center.
    if (this.time > this.bannerUntil) this.banner.classList.remove('show');
    if (this.time > this.centerUntil) this.center.classList.remove('show');

    // Over-head labels.
    for (const p of w.players) {
      const L = this.labels[p.id]!;
      if (!p.alive) {
        if (L.root.style.display !== 'none') L.root.style.display = 'none';
        continue;
      }
      const x = p.prevX + (p.x - p.prevX) * alpha;
      const y = p.prevY + (p.y - p.prevY) * alpha;
      proj.project(x, y, 2.55, pt);
      if (!pt.visible) {
        if (L.root.style.display !== 'none') L.root.style.display = 'none';
        continue;
      }
      if (L.root.style.display === 'none') L.root.style.display = '';
      L.root.style.transform = `translate3d(${pt.x.toFixed(1)}px, ${pt.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
      const hp = Math.ceil(p.hp);
      if (hp !== L.lastHp) {
        L.fill.style.transform = `scaleX(${(p.hp / w.cfg.match.maxHp).toFixed(3)})`;
        L.lastHp = hp;
      }
      setText(L.chev, '▲'.repeat(p.threat));
      L.root.dataset.threat = String(p.threat);
      const showBounty = p.id !== this.meId && (p.threat >= 2 || w.isRevealed(p));
      setText(L.bounty, showBounty ? `◆ ${fmtNumber(w.bountyOf(p))}` : '');
      L.root.classList.toggle('od', p.overdriveTimer > 0);
      L.root.classList.toggle('shielded', p.invuln > 0);
    }

    // Damage numbers float up and stick to the world.
    for (const n of this.numbers) {
      if (!n.active) continue;
      const age = this.time - n.t;
      if (age > 0.75) {
        n.active = false;
        n.el.className = 'dmg';
        continue;
      }
      proj.project(n.x, n.y, 2.2 + age * 1.6, pt);
      n.el.style.transform = `translate3d(${pt.x.toFixed(1)}px, ${pt.y.toFixed(1)}px, 0) translate(-50%, -50%) scale(${(1.25 - age * 0.5).toFixed(2)})`;
      n.el.style.opacity = String(Math.min(1, (0.75 - age) * 4));
    }

    // Extraction status.
    if (me && me.extractPad >= 0) {
      const pad = w.pads[me.extractPad]!;
      const need = extractionDuration(w);
      this.extract.classList.add('show');
      this.extract.classList.toggle('contested', pad.contested);
      setText(this.extractText, pad.contested ? t('hud.contested') : `${t('hud.extracting')} ${Math.max(0, need - me.extractProgress).toFixed(1)}s`);
      this.extractBar.style.transform = `scaleX(${Math.min(1, me.extractProgress / need).toFixed(3)})`;
    } else if (me && me.alive && me.carried > 0 && w.pads.some((p) => p.state === 'open') && (!this.hintShown || w.finalCall)) {
      this.extract.classList.add('show');
      this.extract.classList.remove('contested');
      setText(this.extractText, t('hud.extractHint'));
      this.extractBar.style.transform = 'scaleX(0)';
      if (!w.finalCall) window.setTimeout(() => (this.hintShown = true), 4000);
    } else {
      this.extract.classList.remove('show');
    }

    // Respawn panel / spectate text.
    if (me && !me.alive && w.phase === 'live') {
      this.respawn.classList.add('show');
      const killer = this.lastKiller(w);
      this.respawn.innerHTML = '';
      if (killer) this.respawn.append(el('div', 'r-by', t('hud.killedBy', { name: killer })));
      this.respawn.append(el('div', 'r-t', t('hud.respawn', { n: Math.ceil(me.respawnTimer) })));
    } else {
      this.respawn.classList.remove('show');
    }

    // Off-screen indicators: revealed enemies (and enemies extracting nearby), open pads, the core.
    let ei = 0;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const margin = 34;
    const addEdge = (x: number, y: number, kind: string, text: string) => {
      proj.project(x, y, 1, pt);
      const inside = pt.x > margin && pt.x < W - margin && pt.y > margin + 50 && pt.y < H - margin;
      if (inside && kind !== 'wanted') return;
      if (inside) return;
      let e = this.edges[ei];
      if (!e) {
        e = el('div', 'edge');
        e.append(el('i'), el('span'));
        this.edgeLayer.appendChild(e);
        this.edges.push(e);
      }
      ei++;
      const cx = W / 2;
      const cy = H / 2;
      const dx = pt.x - cx;
      const dy = pt.y - cy;
      const k = Math.min((W / 2 - margin) / Math.max(1, Math.abs(dx)), (H / 2 - margin - 30) / Math.max(1, Math.abs(dy)));
      const ex = cx + dx * Math.min(1, k);
      const ey = cy + dy * Math.min(1, k);
      e.style.display = '';
      e.className = `edge ${kind}`;
      e.style.transform = `translate3d(${ex.toFixed(0)}px, ${ey.toFixed(0)}px, 0) translate(-50%, -50%)`;
      (e.firstChild as HTMLElement).style.transform = `rotate(${Math.atan2(dy, dx)}rad)`;
      setText(e.lastChild as HTMLElement, text);
    };
    if (me) {
      for (const p of w.players) {
        if (p.id === this.meId || !p.alive) continue;
        const nearExtract = p.extractPad >= 0 && Math.hypot(p.x - me.x, p.y - me.y) < 25;
        if (w.isRevealed(p) || nearExtract) addEdge(p.x, p.y, 'wanted', fmtNumber(w.bountyOf(p)));
      }
      if (me.carried > 0 || this.training) for (const pad of w.pads) if (pad.state === 'open') addEdge(pad.x, pad.y, 'pad', '');
      for (const pk of w.pickups) if (pk.active && pk.kind === 'core') addEdge(pk.x, pk.y, 'core', '');
    }
    for (let i = ei; i < this.edges.length; i++) if (this.edges[i]!.style.display !== 'none') this.edges[i]!.style.display = 'none';

    // Vignettes.
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.5);
    const low = me && me.alive && me.hp < 35 ? (1 - me.hp / 35) * (0.55 + 0.25 * Math.sin(this.time * 6)) : 0;
    const v = Math.min(1, low + this.damageFlash * (settings.value.reduceFlashes ? 0.4 : 0.8));
    this.vignette.style.opacity = v.toFixed(3);
    this.root.classList.toggle('od-active', !!me && me.overdriveTimer > 0);

    // FPS.
    this.frames++;
    this.fpsAcc += dt;
    if (this.fpsAcc > 0.5) {
      const fps = this.frames / this.fpsAcc;
      this.frames = 0;
      this.fpsAcc = 0;
      this.fps.style.display = settings.value.showFps ? '' : 'none';
      if (settings.value.showFps) setText(this.fps, `${fps.toFixed(0)} FPS · ${perf.calls} dc · ${(perf.scale * 100).toFixed(0)}%`);
    }
  }

  private killerOf = new Map<number, number>();
  noteKill(e: SimEvent): void {
    if (e.t === 'kill') this.killerOf.set(e.victim, e.killer);
  }

  private lastKiller(w: World): string | null {
    const k = this.killerOf.get(this.meId);
    if (k === undefined || k < 0) return null;
    return w.players[k]?.name ?? null;
  }

  killerId(): number {
    return this.killerOf.get(this.meId) ?? -1;
  }

  dispose(): void {
    this.root.remove();
  }
}
