/**
 * Menu screens. Every visible control is functional (brief §21: no dummy
 * buttons) — features that do not exist yet are simply not shown.
 */
import { CHARACTERS, CHARACTER_IDS, type CharacterId } from '../config/characters';
import { WEAPONS, WEAPON_IDS, type WeaponId } from '../config/weapons';
import { QUALITY, type QualityId } from '../config/graphics';
import { LOCALES, fmtNumber, t, type I18nKey, type LocaleId } from '../i18n';
import { settings, type ColorblindMode, type ControlScheme, type Settings } from '../services/settings';
import { profile, xpForLevel } from '../services/profile';
import { clearTelemetry, telemetryRecords } from '../services/telemetry';
import { remove } from '../services/storage';
import type { MatchResult } from '../sim/results';
import type { Difficulty } from '../ai/profiles';
import { audio } from '../audio/engine';
import { button, clear, el } from './dom';

export const VERSION = '0.1.0-vs';

function click(): void {
  audio.play('uiClick');
}

function screen(cls: string, title?: string, onBack?: () => void): { root: HTMLElement; body: HTMLElement } {
  const root = el('div', `screen ${cls}`);
  if (title !== undefined) {
    const head = el('div', 'screen-head');
    if (onBack)
      head.append(
        button('back-btn', `‹ ${t('menu.back')}`, () => {
          audio.play('uiBack');
          onBack();
        }),
      );
    head.append(el('h2', '', title));
    root.append(head);
  }
  const body = el('div', 'screen-body');
  root.append(body);
  return { root, body };
}

// ------------------------------------------------------------------ main menu
export interface MenuActions {
  play(): void;
  training(): void;
  tutorial(): void;
  loadout(): void;
  settings(): void;
  profile(): void;
}

export function menuScreen(a: MenuActions): HTMLElement {
  const { root, body } = screen('menu');
  const s = settings.value;
  const p = profile.value;
  const left = el('div', 'menu-left');
  const logo = el('div', 'logo');
  logo.innerHTML = '<span class="logo-mark"></span><span class="logo-word">OVER<b>DRIVE</b></span>';
  left.append(logo, el('div', 'tagline', t('app.tagline')));
  const chip = el('div', 'player-chip');
  const lvl = el('div', 'lvl', t('menu.level', { n: p.level }));
  const xpBar = el('div', 'xp');
  const xpFill = el('i');
  xpFill.style.transform = `scaleX(${(p.xp / xpForLevel(p.level)).toFixed(3)})`;
  xpBar.append(xpFill);
  chip.append(el('div', 'pname', s.playerName), lvl, xpBar);
  left.append(chip);
  const nav = el('nav', 'menu-nav');
  const navItem = (key: I18nKey, fn: () => void) =>
    nav.append(
      button('nav-btn', t(key), () => {
        click();
        fn();
      }),
    );
  navItem('menu.loadout', a.loadout);
  navItem('menu.training', a.training);
  navItem('menu.profile', a.profile);
  navItem('menu.settings', a.settings);
  navItem('menu.tutorial', a.tutorial);
  left.append(nav);

  const right = el('div', 'menu-right');
  const agent = el('div', 'agent-tag');
  agent.append(el('b', '', t(CHARACTERS[s.character].nameKey as I18nKey)), el('span', '', `${t(CHARACTERS[s.character].roleKey as I18nKey)} · ${t(WEAPONS[s.weapon].nameKey as I18nKey)}`));
  const diff = el('div', 'seg diff');
  diff.append(el('span', 'seg-label', t('menu.bots')));
  for (const d of ['easy', 'normal', 'hard'] as Difficulty[]) {
    const b = button(`seg-btn${s.difficulty === d ? ' on' : ''}`, t(`diff.${d}` as I18nKey), () => {
      click();
      settings.update({ difficulty: d });
      diff.querySelectorAll('.seg-btn').forEach((x) => x.classList.remove('on'));
      b.classList.add('on');
    });
    diff.append(b);
  }
  const play = button('play-btn', '', () => {
    audio.play('uiConfirm');
    a.play();
  });
  play.innerHTML = `<span class="pb-main">${t('menu.play')}</span><span class="pb-sub">${t('menu.mode')} · ${t('menu.modeDesc')}</span>`;
  right.append(agent, diff, play, el('div', 'offline-note', `${t('app.offline')} — ${t('menu.botsNote')}`));
  body.append(left, right);
  return root;
}

// ------------------------------------------------------------------ loadout
function statBar(label: string, v: number): HTMLElement {
  const row = el('div', 'stat');
  const bar = el('div', 'bar');
  const fill = el('i');
  fill.style.transform = `scaleX(${Math.max(0.05, Math.min(1, v)).toFixed(2)})`;
  bar.append(fill);
  row.append(el('span', '', label), bar);
  return row;
}

function weaponStats(id: WeaponId): [number, number, number, number] {
  const w = WEAPONS[id];
  const dps = (w.damage * w.pellets) / w.fireInterval;
  const burst = w.charge ? w.damage : w.damage * w.pellets;
  return [Math.min(1, burst / 70), Math.min(1, 1 / w.fireInterval / 11), Math.min(1, w.range / 28), id === 'shock' ? 0.8 : id === 'vortex' ? 0.9 * Math.min(1, dps / 90) + 0.1 : 0.45];
}

export function loadoutScreen(onBack: () => void, onChange: () => void): HTMLElement {
  const { root, body } = screen('loadout', t('loadout.title'), onBack);
  const tabs = el('div', 'tabs');
  const panel = el('div', 'cards');
  let tab: 'agent' | 'weapon' = 'agent';
  const render = () => {
    clear(panel);
    const s = settings.value;
    if (tab === 'agent') {
      for (const id of CHARACTER_IDS) {
        const c = CHARACTERS[id];
        const card = el('div', `card${s.character === id ? ' on' : ''}`);
        card.style.setProperty('--accent', `#${c.accent.toString(16).padStart(6, '0')}`);
        card.append(el('div', 'card-title', t(c.nameKey as I18nKey)), el('div', 'card-role', t(c.roleKey as I18nKey)), el('p', 'card-bio', t(`${c.nameKey}.bio` as I18nKey)));
        const ab = el('div', 'card-ability');
        ab.append(el('b', '', `${t('loadout.ability')} · ${t(c.ability.nameKey as I18nKey)}`), el('span', '', t(`${c.ability.nameKey}.desc` as I18nKey)), el('em', '', t('loadout.cooldown', { n: c.ability.cooldown })));
        card.append(ab);
        card.append(
          button(`equip${s.character === id ? ' on' : ''}`, s.character === id ? t('loadout.equipped') : t('loadout.equip'), () => {
            click();
            settings.update({ character: id as CharacterId });
            onChange();
            render();
          }),
        );
        panel.append(card);
      }
    } else {
      for (const id of WEAPON_IDS) {
        const w = WEAPONS[id];
        const card = el('div', `card${s.weapon === id ? ' on' : ''}`);
        const [d, r, rg, h] = weaponStats(id);
        card.append(el('div', 'card-title', t(w.nameKey as I18nKey)), el('p', 'card-bio', t(`${w.nameKey}.desc` as I18nKey)));
        card.append(statBar(t('stat.damage'), d), statBar(t('stat.rate'), r), statBar(t('stat.range'), rg), statBar(t('stat.handling'), h));
        card.append(el('div', 'card-crit', `${t('loadout.crit')} · ${t(`${w.nameKey}.crit` as I18nKey)}`));
        card.append(
          button(`equip${s.weapon === id ? ' on' : ''}`, s.weapon === id ? t('loadout.equipped') : t('loadout.equip'), () => {
            click();
            settings.update({ weapon: id });
            onChange();
            render();
          }),
        );
        panel.append(card);
      }
    }
  };
  for (const [k, key] of [
    ['agent', 'loadout.agent'],
    ['weapon', 'loadout.weapon'],
  ] as const) {
    const b = button(`tab${tab === k ? ' on' : ''}`, t(key), () => {
      click();
      tab = k;
      tabs.querySelectorAll('.tab').forEach((x) => x.classList.remove('on'));
      b.classList.add('on');
      render();
    });
    tabs.append(b);
  }
  body.append(tabs, panel);
  render();
  return root;
}

// ------------------------------------------------------------------ settings
function seg<T extends string | number>(label: string, options: [T, string][], value: T, onPick: (v: T) => void, desc?: (v: T) => string): HTMLElement {
  const row = el('div', 'set-row');
  row.append(el('label', '', label));
  const g = el('div', 'seg');
  const d = el('div', 'set-desc');
  for (const [v, text] of options) {
    const b = button(`seg-btn${v === value ? ' on' : ''}`, text, () => {
      click();
      g.querySelectorAll('.seg-btn').forEach((x) => x.classList.remove('on'));
      b.classList.add('on');
      onPick(v);
      if (desc) d.textContent = desc(v);
    });
    g.append(b);
  }
  row.append(g);
  if (desc) {
    d.textContent = desc(value);
    row.append(d);
  }
  return row;
}

function slider(label: string, min: number, max: number, step: number, value: number, onChange: (v: number) => void, fmt = (v: number) => `${Math.round(v * 100)}%`): HTMLElement {
  const row = el('div', 'set-row');
  row.append(el('label', '', label));
  const wrap = el('div', 'slider');
  const input = el('input', 'ui-interactive');
  input.type = 'range';
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  input.value = String(value);
  const out = el('span', 'val', fmt(value));
  input.addEventListener('input', () => {
    const v = Number(input.value);
    out.textContent = fmt(v);
    onChange(v);
  });
  wrap.append(input, out);
  row.append(wrap);
  return row;
}

function toggle(label: string, value: boolean, onChange: (v: boolean) => void, desc?: string): HTMLElement {
  const row = el('div', 'set-row');
  row.append(el('label', '', label));
  const b = button(`toggle${value ? ' on' : ''}`, '', () => {
    click();
    const v = !b.classList.contains('on');
    b.classList.toggle('on', v);
    onChange(v);
  });
  b.setAttribute('role', 'switch');
  b.setAttribute('aria-checked', String(value));
  row.append(b);
  if (desc) row.append(el('div', 'set-desc', desc));
  return row;
}

export function settingsScreen(onBack: () => void, opts: { inMatch: boolean; onQualityChange: (q: QualityId) => void; onLanguageChange: () => void; onReplayTutorial?: () => void }): HTMLElement {
  const { root, body } = screen('settings', t('set.title'), onBack);
  const s = settings.value;
  const up = (patch: Partial<Settings>) => settings.update(patch);
  const nav = el('div', 'set-nav');
  const content = el('div', 'set-content');
  const sections: [I18nKey, () => HTMLElement[]][] = [
    [
      'set.graphics',
      () => [
        seg<QualityId>(t('set.quality'), (Object.keys(QUALITY) as QualityId[]).map((q) => [q, t(`q.${q}` as I18nKey)]), s.quality, (v) => {
          up({ quality: v, fpsCap: QUALITY[v].fps });
          opts.onQualityChange(v);
        }),
        seg<number>(t('set.fps'), [[30, '30'], [60, '60'], [120, '120']], s.fpsCap, (v) => up({ fpsCap: v as 30 | 60 | 120 })),
        toggle(t('set.showFps'), s.showFps, (v) => up({ showFps: v })),
      ],
    ],
    [
      'set.audio',
      () => [
        slider(t('set.master'), 0, 1, 0.05, s.masterVolume, (v) => up({ masterVolume: v })),
        slider(t('set.music'), 0, 1, 0.05, s.musicVolume, (v) => up({ musicVolume: v })),
        slider(t('set.sfx'), 0, 1, 0.05, s.sfxVolume, (v) => up({ sfxVolume: v })),
        slider(t('set.voice'), 0, 1, 0.05, s.voiceVolume, (v) => up({ voiceVolume: v })),
        toggle(t('set.haptics'), s.haptics, (v) => up({ haptics: v })),
      ],
    ],
    [
      'set.controls',
      () => [
        seg<ControlScheme>(t('set.scheme'), [['twinstick', t('scheme.twinstick')], ['assisted', t('scheme.assisted')], ['advanced', t('scheme.advanced')]], s.controlScheme, (v) => up({ controlScheme: v }), (v) => t(`scheme.${v}.desc` as I18nKey)),
        toggle(t('set.leftHanded'), s.leftHanded, (v) => up({ leftHanded: v })),
        slider(t('set.buttonScale'), 0.8, 1.3, 0.05, s.buttonScale, (v) => up({ buttonScale: v })),
        slider(t('set.buttonOpacity'), 0.3, 1, 0.05, s.buttonOpacity, (v) => up({ buttonOpacity: v })),
        slider(t('set.sensitivity'), 0.6, 1.6, 0.05, s.aimSensitivity, (v) => up({ aimSensitivity: v }), (v) => v.toFixed(2)),
        slider(t('set.aimAssist'), 0, 1, 0.05, s.aimAssist, (v) => up({ aimAssist: v })),
      ],
    ],
    [
      'set.access',
      () => [
        toggle(t('set.reduceFlashes'), s.reduceFlashes, (v) => up({ reduceFlashes: v })),
        seg<number>(t('set.shake'), [[0, '0%'], [0.5, '50%'], [1, '100%']], s.cameraShake, (v) => up({ cameraShake: v })),
        seg<ColorblindMode>(t('set.colorblind'), [['off', t('cb.off')], ['protan', t('cb.protan')], ['deutan', t('cb.deutan')], ['tritan', t('cb.tritan')]], s.colorblind, (v) => up({ colorblind: v })),
        slider(t('set.textScale'), 0.9, 1.3, 0.05, s.textScale, (v) => {
          up({ textScale: v });
          document.documentElement.style.setProperty('--text-scale', String(v));
        }),
      ],
    ],
    [
      'set.game',
      () => {
        const nameRow = el('div', 'set-row');
        nameRow.append(el('label', '', t('set.name')));
        const inp = el('input', 'ui-interactive text-input');
        inp.maxLength = 14;
        inp.value = s.playerName;
        inp.addEventListener('change', () => up({ playerName: inp.value.trim().toUpperCase().replace(/[^A-Z0-9_\- ]/g, '').slice(0, 14) || 'PLAYER' }));
        nameRow.append(inp);
        const langs: [LocaleId | 'auto', string][] = [['auto', t('lang.auto')], ...(Object.keys(LOCALES) as LocaleId[]).map((l) => [l, LOCALES[l].name] as [LocaleId, string])];
        const rows = [
          seg<LocaleId | 'auto'>(t('set.language'), langs, s.language, (v) => {
            up({ language: v });
            opts.onLanguageChange();
          }),
          nameRow,
          seg<Difficulty>(t('set.difficulty'), [['easy', t('diff.easy')], ['normal', t('diff.normal')], ['hard', t('diff.hard')]], s.difficulty, (v) => up({ difficulty: v })),
        ];
        if (!opts.inMatch && opts.onReplayTutorial) rows.push(button('wide-btn', t('set.replayTutorial'), () => opts.onReplayTutorial!()));
        return rows;
      },
    ],
    [
      'set.privacy',
      () => {
        const diag = button('wide-btn', t('set.copyDiag'), () => {
          const info = {
            version: VERSION,
            ua: navigator.userAgent,
            dpr: window.devicePixelRatio,
            screen: `${window.screen.width}x${window.screen.height}`,
            settings: settings.value,
            recentPerf: telemetryRecords().slice(-5).map((r) => ({ fps: r.fpsAvg, p5: r.fpsP5, q: r.quality, scale: r.renderScale })),
          };
          void navigator.clipboard?.writeText(JSON.stringify(info, null, 2)).then(
            () => (diag.textContent = t('set.copied')),
            () => (diag.textContent = '✕'),
          );
        });
        return [
          el('p', 'set-note', t('set.privacyNote')),
          toggle(t('set.telemetry'), s.telemetry, (v) => {
            up({ telemetry: v });
            if (!v) clearTelemetry();
          }, t('set.telemetryDesc')),
          button('wide-btn', t('set.resetSettings'), () => {
            settings.reset();
            onBack();
          }),
          button('wide-btn danger', t('set.deleteData'), () => {
            if (!window.confirm(t('set.deleteConfirm'))) return;
            profile.reset();
            clearTelemetry();
            remove('overdrive.settings.v1');
            window.location.reload();
          }),
          el('div', 'set-sub', t('set.support')),
          diag,
          el('p', 'set-note', t('set.version', { v: VERSION })),
        ];
      },
    ],
  ];
  let active = 0;
  const show = (i: number) => {
    active = i;
    nav.querySelectorAll('.nav-btn').forEach((b, j) => b.classList.toggle('on', j === i));
    clear(content);
    for (const r of sections[i]![1]()) content.append(r);
  };
  sections.forEach(([key], i) =>
    nav.append(
      button(`nav-btn${i === active ? ' on' : ''}`, t(key), () => {
        click();
        show(i);
      }),
    ),
  );
  body.append(nav, content);
  show(0);
  return root;
}

// ------------------------------------------------------------------ profile
export function profileScreen(onBack: () => void): HTMLElement {
  const { root, body } = screen('profile', t('prof.title'), onBack);
  const p = profile.value;
  const grid = el('div', 'stat-grid');
  const tile = (k: I18nKey, v: string) => {
    const d = el('div', 'tile');
    d.append(el('b', '', v), el('span', '', t(k)));
    grid.append(d);
  };
  tile('prof.level', String(p.level));
  tile('prof.matches', fmtNumber(p.matches));
  tile('prof.wins', fmtNumber(p.wins));
  tile('prof.top3', fmtNumber(p.top3));
  tile('prof.kills', fmtNumber(p.kills));
  tile('prof.extractions', fmtNumber(p.extractions));
  tile('prof.bestBounty', fmtNumber(p.bestBounty));
  tile('prof.bestSecured', fmtNumber(p.bestSecured));
  const recent = el('div', 'recent');
  recent.append(el('h3', '', t('prof.recent')));
  if (!p.recent.length) recent.append(el('p', 'muted', t('prof.none')));
  for (const m of p.recent) {
    const r = el('div', `recent-row${m.place === 1 ? ' win' : ''}`);
    r.append(el('b', '', `#${m.place}`), el('span', '', `${t(`char.${m.character}` as I18nKey)} · ${t(`weapon.${m.weapon}` as I18nKey)}`), el('span', '', `${fmtNumber(m.secured)} · ${m.kills}/${m.deaths}`), el('em', '', t('res.xp', { n: m.xp })));
    recent.append(r);
  }
  body.append(grid, recent, el('p', 'muted', t('prof.local')));
  return root;
}

// ------------------------------------------------------------------ results
export function resultsScreen(r: MatchResult, meId: number, rewards: { xp: number; levelsGained: number; newBestSecured: boolean; newBestBounty: boolean } | null, onReplay: () => void, onMenu: () => void): HTMLElement {
  const { root, body } = screen('results');
  const me = r.ranking.find((x) => x.id === meId)!;
  const head = el('div', 'res-head');
  head.append(el('div', `res-title${me.place === 1 ? ' win' : ''}`, me.place === 1 ? t('res.victory') : t('res.title')), el('div', 'res-place', t('res.place', { n: me.place })));
  const mine = el('div', 'res-mine');
  const kv = (k: I18nKey, v: string, hot = false) => {
    const d = el('div', `kv${hot ? ' hot' : ''}`);
    d.append(el('b', '', v), el('span', '', t(k)));
    mine.append(d);
  };
  kv('res.secured', fmtNumber(me.secured), true);
  kv('res.kills', String(me.kills));
  kv('res.assists', String(me.assists));
  kv('res.damage', fmtNumber(me.damage));
  kv('res.accuracy', `${Math.round(me.accuracy * 100)}%`);
  kv('res.extractions', String(me.extractions));
  kv('res.maxBounty', fmtNumber(me.maxBounty));
  const side = el('div', 'res-side');
  const xp = el('div', 'res-xp');
  xp.append(el('b', '', t('res.xp', { n: rewards?.xp ?? me.xp })));
  if (rewards?.levelsGained) xp.append(el('span', 'lvlup', t('res.levelUp', { n: profile.value.level })));
  if (rewards?.newBestSecured || rewards?.newBestBounty) xp.append(el('span', 'best', t('res.best')));
  if (me.survivorBank > 0) xp.append(el('span', '', t('res.survivor', { n: fmtNumber(me.survivorBank) })));
  side.append(xp);
  const hl = [...r.highlights].filter((h) => h.player === meId).sort((a, b) => b.value - a.value)[0];
  if (hl) {
    const h = el('div', 'res-hl');
    h.append(el('span', '', t('res.highlight')), el('b', '', t(`hl.${hl.type}` as I18nKey, { n: hl.value })));
    side.append(h);
  }
  const awards = el('div', 'res-awards');
  awards.append(el('h3', '', t('res.awards')));
  for (const a of r.awards) {
    const who = r.ranking.find((x) => x.id === a.player)!;
    const row = el('div', `award${a.player === meId ? ' mine' : ''}`);
    row.append(el('b', '', t(`award.${a.type}` as I18nKey)), el('span', '', a.player === meId ? t('hud.you') : who.name));
    awards.append(row);
  }
  side.append(awards);
  const table = el('div', 'res-table');
  const hdr = el('div', 'tr th');
  for (const k of ['#', t('res.player'), t('res.secured'), t('res.kills'), t('res.deaths')]) hdr.append(el('span', '', k));
  table.append(hdr);
  for (const row of r.ranking) {
    const tr = el('div', `tr${row.id === meId ? ' me' : ''}`);
    const name = el('span', 'nm', row.id === meId ? `${row.name} (${t('hud.you')})` : row.name);
    if (row.isBot) name.append(el('i', 'bot', t('hud.bot')));
    tr.append(el('span', '', String(row.place)), name, el('span', '', fmtNumber(row.secured)), el('span', '', String(row.kills)), el('span', '', String(row.deaths)));
    table.append(tr);
  }
  const actions = el('div', 'res-actions');
  actions.append(
    button('play-btn small', t('res.replay'), () => {
      audio.play('uiConfirm');
      onReplay();
    }),
    button('nav-btn', t('res.menu'), () => {
      audio.play('uiBack');
      onMenu();
    }),
  );
  const main = el('div', 'res-main');
  main.append(head, mine, table);
  if (me.place > 1) main.append(el('p', 'muted', t('res.encourage')));
  body.append(main, side, actions);
  return root;
}

// ------------------------------------------------------------------ pause
export function pauseScreen(onResume: () => void, onSettings: () => void, onQuit: () => void, training: boolean): HTMLElement {
  const { root, body } = screen('pause');
  body.append(
    el('h2', '', t('hud.paused')),
    button('play-btn small', t('hud.resume'), () => {
      click();
      onResume();
    }),
    button('nav-btn', t('menu.settings'), () => {
      click();
      onSettings();
    }),
    button('nav-btn danger', training ? t('train.exit') : t('hud.quit'), () => {
      audio.play('uiBack');
      onQuit();
    }),
  );
  return root;
}
