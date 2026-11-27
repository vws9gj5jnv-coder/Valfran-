/**
 * Application flow:
 *   boot (logo) → first launch: tutorial → real match
 *               → otherwise: main menu ⇄ loadout / settings / profile
 *   menu → match → results → PLAY AGAIN (one tap) or menu
 */
import { GameRenderer } from '../render/renderer';
import { Showroom } from '../render/showroom';
import { InputController } from '../input/controller';
import { settings } from '../services/settings';
import { profile } from '../services/profile';
import { recordMatch, recordTutorial } from '../services/telemetry';
import { setLocale, t } from '../i18n';
import { audio } from '../audio/engine';
import { Session, type SessionMode } from './session';
import { TutorialScript, TUTORIAL_STEPS, type TutorialStep } from './tutorial';
import { loadoutScreen, menuScreen, pauseScreen, profileScreen, resultsScreen, settingsScreen } from '../ui/screens';
import { button, el } from '../ui/dom';
import type { MatchResult } from '../sim/results';
import type { I18nKey } from '../i18n';

export class App {
  private readonly renderer: GameRenderer;
  private readonly input: InputController;
  private readonly showroom = new Showroom();
  private readonly hudLayer: HTMLElement;
  private readonly screens: HTMLElement;
  private session: Session | null = null;
  private menuRaf = 0;
  private lastMenu = 0;
  private overlay: HTMLElement | null = null;
  private tutorialUi: HTMLElement | null = null;

  constructor(private readonly root: HTMLElement, canvas: HTMLCanvasElement) {
    this.renderer = new GameRenderer(canvas, settings.value.quality);
    this.showroom.setEnvironment(this.renderer.envMap);
    this.hudLayer = el('div', 'hud-layer');
    this.screens = el('div', 'screens');
    this.root.append(this.hudLayer, this.screens);
    this.input = new InputController(this.root);
    this.input.enabled = false;
    this.input.onPause = () => this.togglePause();
    const resize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.renderer.resize(w, h);
      this.showroom.resize(w / h);
    };
    window.addEventListener('resize', resize);
    window.addEventListener('orientationchange', () => window.setTimeout(resize, 200));
    resize();
    // Auto-pause when the app is backgrounded (calls, app switch, sleep).
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.session && !this.session.paused) this.togglePause();
    });
    settings.subscribe((s) => {
      document.documentElement.style.setProperty('--text-scale', String(s.textScale));
    });
    document.documentElement.style.setProperty('--text-scale', String(settings.value.textScale));
  }

  /** Dev hooks, only reachable when the page is opened with ?debug. */
  get debug() {
    return {
      session: () => this.session,
      fastForward: (s: number) => this.session?.fastForward(s),
      stats: () => this.renderer.stats,
      start: (mode: SessionMode) => this.startSession(mode),
      menu: () => this.showMenu(),
    };
  }

  // ------------------------------------------------------------------ boot
  boot(): void {
    setLocale(settings.value.language);
    const splash = el('div', 'splash');
    splash.innerHTML = `<div class="logo big"><span class="logo-mark"></span><span class="logo-word">OVER<b>DRIVE</b></span></div><div class="tagline">${t('app.tagline')}</div><div class="tap">${t('app.tap')}</div>`;
    this.screens.append(splash);
    this.startMenuLoop();
    const go = async () => {
      splash.removeEventListener('pointerdown', go);
      window.removeEventListener('keydown', go);
      splash.classList.add('out');
      await audio.unlock();
      this.tryFullscreen();
      window.setTimeout(() => {
        splash.remove();
        if (!settings.value.tutorialDone) this.startSession('tutorial');
        else this.showMenu();
      }, 350);
    };
    window.setTimeout(() => {
      splash.classList.add('ready');
      splash.addEventListener('pointerdown', go);
      window.addEventListener('keydown', go);
    }, 900);
  }

  private tryFullscreen(): void {
    if (!window.matchMedia('(pointer: coarse)').matches) return;
    const d = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
    try {
      const p = d.requestFullscreen?.({ navigationUI: 'hide' }) ?? d.webkitRequestFullscreen?.();
      void Promise.resolve(p)
        .then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> })?.lock?.('landscape'))
        .catch(() => undefined);
    } catch {
      /* fullscreen is optional */
    }
  }

  // ------------------------------------------------------------------ menu backdrop
  private startMenuLoop(): void {
    cancelAnimationFrame(this.menuRaf);
    this.lastMenu = performance.now();
    const loop = (now: number) => {
      this.menuRaf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - this.lastMenu) / 1000);
      this.lastMenu = now;
      const s = settings.value;
      this.showroom.setCharacter(s.character, s.weapon);
      this.showroom.render(this.renderer.renderer, dt);
    };
    this.menuRaf = requestAnimationFrame(loop);
    audio.musicIntensity(0);
  }

  private stopMenuLoop(): void {
    cancelAnimationFrame(this.menuRaf);
  }

  private setScreen(node: HTMLElement | null): void {
    this.screens.innerHTML = '';
    if (node) this.screens.append(node);
  }

  showMenu(): void {
    this.endSession();
    this.input.setTouchMode(this.input.touchMode);
    this.root.classList.remove('in-match');
    this.startMenuLoop();
    audio.musicStart();
    audio.musicIntensity(0);
    this.setScreen(
      menuScreen({
        play: () => this.startSession('match'),
        training: () => this.startSession('training'),
        tutorial: () => this.startSession('tutorial'),
        loadout: () => this.setScreen(loadoutScreen(() => this.showMenu(), () => undefined)),
        settings: () => this.setScreen(this.settingsNode(false, () => this.showMenu())),
        profile: () => this.setScreen(profileScreen(() => this.showMenu())),
      }),
    );
  }

  private settingsNode(inMatch: boolean, onBack: () => void): HTMLElement {
    return settingsScreen(onBack, {
      inMatch,
      onQualityChange: (q) => this.renderer.applyQuality(q),
      onLanguageChange: () => {
        setLocale(settings.value.language);
        if (!inMatch) this.setScreen(this.settingsNode(inMatch, onBack));
      },
      onReplayTutorial: () => this.startSession('tutorial'),
    });
  }

  // ------------------------------------------------------------------ sessions
  private startSession(mode: SessionMode): void {
    this.endSession();
    this.stopMenuLoop();
    this.setScreen(null);
    this.root.classList.add('in-match');
    const seed = (Date.now() ^ (Math.random() * 0x7fffffff)) >>> 0;
    let script: TutorialScript | null = null;
    const session = new Session(this.renderer, this.input, this.hudLayer, mode, seed, {
      onEnd: (r, perf) => this.onMatchEnd(r, perf, mode),
      onPause: () => this.togglePause(),
      onTick: () => {
        if (!script) return;
        script.tick();
        session.botsEnabled = script.botsEnabled;
        this.renderer.setBeacon(script.beacon);
      },
      onEvent: (e) => script?.event(e),
    });
    this.session = session;
    if (mode === 'tutorial') {
      script = new TutorialScript(session.world, session.bundle.humanId, 1);
      session.botsEnabled = false;
      this.renderer.setBeacon(script.beacon);
      this.mountTutorialUi(script);
    }
    session.start();
  }

  private endSession(): void {
    this.closeOverlay();
    this.tutorialUi?.remove();
    this.tutorialUi = null;
    if (this.session) {
      this.session.dispose();
      this.session = null;
    }
    this.input.enabled = false;
  }

  private onMatchEnd(r: MatchResult, perf: { fpsAvg: number; fpsP5: number; renderScale: number }, mode: SessionMode): void {
    if (!this.session) return;
    const meId = this.session.bundle.humanId;
    const weapon = this.session.me.loadout;
    recordMatch(r, meId, perf, mode);
    const rewards = mode === 'match' ? profile.applyMatch(r, meId, weapon) : null;
    this.endSession();
    this.root.classList.remove('in-match');
    this.startMenuLoop();
    this.setScreen(resultsScreen(r, meId, rewards, () => this.startSession('match'), () => this.showMenu()));
  }

  // ------------------------------------------------------------------ pause
  private togglePause(): void {
    const s = this.session;
    if (!s) return;
    if (s.paused) {
      this.closeOverlay();
      s.resume();
      return;
    }
    s.pause();
    this.openOverlay(
      pauseScreen(
        () => {
          this.closeOverlay();
          s.resume();
        },
        () => this.openOverlay(this.settingsNode(true, () => this.togglePauseRefresh())),
        () => this.showMenu(),
        s.mode !== 'match',
      ),
    );
  }

  private togglePauseRefresh(): void {
    // Back from settings → pause menu again.
    const s = this.session;
    if (!s) return;
    this.closeOverlay();
    s.paused = false;
    this.togglePause();
  }

  private openOverlay(node: HTMLElement): void {
    this.closeOverlay();
    this.overlay = el('div', 'overlay');
    this.overlay.append(node);
    this.root.append(this.overlay);
  }

  private closeOverlay(): void {
    this.overlay?.remove();
    this.overlay = null;
  }

  // ------------------------------------------------------------------ tutorial UI
  private mountTutorialUi(script: TutorialScript): void {
    const ui = el('div', 'tutorial ui-interactive');
    const card = el('div', 'tut-card');
    const dots = el('div', 'tut-dots');
    TUTORIAL_STEPS.forEach(() => dots.append(el('i')));
    const title = el('div', 'tut-title');
    const hint = el('div', 'tut-hint');
    card.append(dots, title, hint);
    const skip = button('tut-skip', t('tut.skip'), () => {
      recordTutorial(`skip:${script.step}`);
      settings.update({ tutorialDone: true });
      this.showMenu();
    });
    ui.append(card, skip);
    this.root.append(ui);
    this.tutorialUi = ui;
    const kb = () => !this.input.touchMode;
    const texts: Record<TutorialStep, [I18nKey, I18nKey, I18nKey]> = {
      move: ['tut.move', 'tut.moveHint', 'tut.moveHintKb'],
      shoot: ['tut.shoot', 'tut.shootHint', 'tut.shootHintKb'],
      dash: ['tut.dash', 'tut.dashHint', 'tut.dashHintKb'],
      overdrive: ['tut.overdrive', 'tut.overdriveHint', 'tut.overdriveHintKb'],
      extract: ['tut.extract', 'tut.extractHint', 'tut.extractHint'],
      rewards: ['tut.rewards', 'tut.rewards', 'tut.rewards'],
    };
    const render = (step: TutorialStep) => {
      const i = TUTORIAL_STEPS.indexOf(step);
      dots.querySelectorAll('i').forEach((d, j) => d.classList.toggle('on', j <= i));
      const [a, b, c] = texts[step];
      title.textContent = t(a);
      hint.textContent = step === 'rewards' ? '' : t(kb() ? c : b);
      card.classList.remove('pop');
      void card.offsetWidth;
      card.classList.add('pop');
      ui.dataset.step = step;
      this.root.dataset.tutorial = step;
      if (step !== 'move') audio.play('uiConfirm');
      recordTutorial(step);
      if (step === 'rewards') {
        settings.update({ tutorialDone: true });
        const done = el('div', 'tut-done');
        const me = this.session?.me;
        done.append(el('div', 'tut-big', `+${me?.secured ?? 0}`), el('p', '', t('tut.rewards')), button('play-btn small', t('tut.done'), () => this.startSession('match')));
        skip.remove();
        card.replaceWith(done);
      }
    };
    script.onStep = render;
    render(script.step);
  }
}
