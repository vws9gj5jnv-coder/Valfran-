/**
 * Input layer: merges touch, keyboard/mouse and gamepad into one InputCmd
 * per simulation tick. Edge-triggered actions are latched between ticks so a
 * tap is never lost when the display runs faster or slower than the sim.
 *
 * Touch schemes (settings.controlScheme):
 *   twinstick — left stick moves, right stick aims and fires while held;
 *               a quick tap on the right stick fires at the auto-target.
 *   assisted  — right side is a big FIRE button that auto-aims.
 *   advanced  — right stick aims only, separate FIRE button.
 */
import { CHARACTERS } from '../config/characters';
import { WEAPONS } from '../config/weapons';
import { clamp } from '../core/math';
import { haptic } from '../services/haptics';
import { settings, type Settings } from '../services/settings';
import { emptyInput, type InputCmd, type Player } from '../sim/types';
import type { World } from '../sim/world';
import { assistAim, leadAngle, pickAutoTarget } from './aimAssist';

interface Stick {
  id: number;
  baseX: number;
  baseY: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  startT: number;
  maxLen: number;
}

type ButtonId = 'dash' | 'ability' | 'overdrive' | 'interact' | 'fire';

export interface InputUi {
  aiming: boolean;
  firing: boolean;
  aimX: number;
  aimY: number;
  autoTarget: Player | null;
}

const DEADZONE = 0.12;
const TAP_TIME = 220;

export class InputController {
  readonly root: HTMLElement;
  private readonly moveEl: HTMLElement;
  private readonly moveKnob: HTMLElement;
  private readonly aimEl: HTMLElement;
  private readonly aimKnob: HTMLElement;
  private readonly buttons: Record<ButtonId, HTMLButtonElement>;
  private move: Stick | null = null;
  private aim: Stick | null = null;
  private held = new Map<number, ButtonId>();
  private fireHeld = false;
  private pending = { dash: false, ability: false, overdrive: false, interact: false };
  private autoBurstUntil = 0;
  private autoRail = false;
  // keyboard / mouse
  private keys = new Set<string>();
  private mouseDown = false;
  private mouseX = 0;
  private mouseY = 0;
  private mouseActiveAt = -1e9;
  // gamepad
  private padPrev: boolean[] = [];
  private padAimX = 0;
  private padAimY = 0;
  touchMode = false;
  enabled = true;
  /** Converts a screen point to sim coordinates (set by the game). */
  screenToSim: ((x: number, y: number) => { x: number; y: number } | null) | null = null;
  readonly ui: InputUi = { aiming: false, firing: false, aimX: 0, aimY: 0, autoTarget: null };
  onPause: (() => void) | null = null;
  private readonly cmd: InputCmd = emptyInput();
  private readonly unsub: () => void;
  private readonly cleanups: (() => void)[] = [];

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'touch-layer';
    this.root.innerHTML = `
      <div class="stick stick-move"><div class="stick-base"><div class="stick-knob"></div></div></div>
      <div class="stick stick-aim"><div class="stick-base"><div class="stick-ring"></div><div class="stick-knob"></div></div></div>
      <button class="tbtn tbtn-fire" data-b="fire" aria-label="fire"><span class="tbtn-icon i-fire"></span></button>
      <button class="tbtn tbtn-dash" data-b="dash" aria-label="dash"><svg class="cd" viewBox="0 0 100 100"><circle cx="50" cy="50" r="46"/></svg><span class="tbtn-icon i-dash"></span><span class="tbtn-pips"></span></button>
      <button class="tbtn tbtn-ability" data-b="ability" aria-label="ability"><svg class="cd" viewBox="0 0 100 100"><circle cx="50" cy="50" r="46"/></svg><span class="tbtn-icon i-ability"></span></button>
      <button class="tbtn tbtn-od" data-b="overdrive" aria-label="overdrive"><svg class="cd" viewBox="0 0 100 100"><circle cx="50" cy="50" r="46"/></svg><span class="tbtn-label">OD</span></button>
      <button class="tbtn tbtn-interact" data-b="interact" aria-label="interact"><span class="tbtn-label">SWAP</span></button>`;
    parent.appendChild(this.root);
    this.moveEl = this.root.querySelector('.stick-move')!;
    this.moveKnob = this.moveEl.querySelector('.stick-knob')!;
    this.aimEl = this.root.querySelector('.stick-aim')!;
    this.aimKnob = this.aimEl.querySelector('.stick-knob')!;
    this.buttons = {
      fire: this.root.querySelector('.tbtn-fire')!,
      dash: this.root.querySelector('.tbtn-dash')!,
      ability: this.root.querySelector('.tbtn-ability')!,
      overdrive: this.root.querySelector('.tbtn-od')!,
      interact: this.root.querySelector('.tbtn-interact')!,
    };
    this.bind();
    this.unsub = settings.subscribe((s) => this.applySettings(s));
    this.applySettings(settings.value);
  }

  setTouchMode(on: boolean): void {
    this.touchMode = on;
    this.root.classList.toggle('active', on);
  }

  applySettings(s: Settings): void {
    this.root.dataset.scheme = s.controlScheme;
    this.root.classList.toggle('lefty', s.leftHanded);
    this.root.style.setProperty('--btn-scale', String(s.buttonScale));
    this.root.style.setProperty('--btn-opacity', String(s.buttonOpacity));
  }

  setAbilityIcon(character: keyof typeof CHARACTERS): void {
    this.buttons.ability.dataset.ability = CHARACTERS[character].ability.id;
  }

  // ------------------------------------------------------------------ binding
  private bind(): void {
    type Ev = WindowEventMap & DocumentEventMap;
    const on = <K extends keyof Ev>(el: EventTarget, type: K, fn: (e: Ev[K]) => void, opts?: AddEventListenerOptions) => {
      el.addEventListener(type, fn as EventListener, opts);
      this.cleanups.push(() => el.removeEventListener(type, fn as EventListener, opts));
    };
    on(this.root, 'pointerdown', (e) => this.onDown(e), { passive: false });
    on(window, 'pointermove', (e) => this.onMovePtr(e), { passive: false });
    on(window, 'pointerup', (e) => this.onUp(e));
    on(window, 'pointercancel', (e) => this.onUp(e));
    on(window, 'touchstart', () => this.setTouchMode(true), { passive: true });
    on(window, 'keydown', (e) => this.onKey(e, true));
    on(window, 'keyup', (e) => this.onKey(e, false));
    on(window, 'blur', () => this.releaseAll());
    on(document, 'visibilitychange', () => {
      if (document.hidden) this.releaseAll();
    });
    on(window, 'mousedown', (e) => {
      if (this.touchMode || (e.target as HTMLElement).closest('.ui-interactive')) return;
      if (e.button === 0) {
        this.mouseDown = true;
        this.mouseActiveAt = performance.now();
      }
      if (e.button === 2) this.pending.dash = true;
    });
    on(window, 'mouseup', (e) => {
      if (e.button === 0) this.mouseDown = false;
    });
    on(window, 'mousemove', (e) => {
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
      if (!this.touchMode) this.mouseActiveAt = performance.now();
    });
    on(window, 'contextmenu', (e) => {
      if (!(e.target as HTMLElement).closest('.ui-interactive')) e.preventDefault();
    });
  }

  private releaseAll(): void {
    this.move = null;
    this.aim = null;
    this.held.clear();
    this.fireHeld = false;
    this.keys.clear();
    this.mouseDown = false;
    this.renderSticks();
  }

  private stickRadius(): number {
    return 58 * settings.value.buttonScale;
  }

  private onDown(e: PointerEvent): void {
    if (!this.enabled || e.pointerType === 'mouse') return;
    this.setTouchMode(true);
    e.preventDefault();
    const btn = (e.target as HTMLElement).closest('.tbtn') as HTMLElement | null;
    if (btn) {
      const id = btn.dataset.b as ButtonId;
      this.held.set(e.pointerId, id);
      btn.classList.add('down');
      if (id === 'fire') this.fireHeld = true;
      else this.pending[id] = true;
      haptic('light');
      return;
    }
    const w = window.innerWidth;
    const lefty = settings.value.leftHanded;
    const isMoveSide = lefty ? e.clientX > w * 0.55 : e.clientX < w * 0.45;
    const scheme = settings.value.controlScheme;
    if (isMoveSide && !this.move) {
      const r = this.stickRadius();
      const bx = clamp(e.clientX, r + 12, w - r - 12);
      const by = clamp(e.clientY, r + 60, window.innerHeight - r - 12);
      this.move = { id: e.pointerId, baseX: bx, baseY: by, x: e.clientX, y: e.clientY, vx: 0, vy: 0, startT: performance.now(), maxLen: 0 };
      this.updateStick(this.move, e.clientX, e.clientY);
    } else if (!isMoveSide && !this.aim && scheme !== 'assisted') {
      const rect = this.aimEl.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      // Aim stick: fixed anchor, but any touch on the right side grabs it.
      this.aim = { id: e.pointerId, baseX: cx, baseY: cy, x: e.clientX, y: e.clientY, vx: 0, vy: 0, startT: performance.now(), maxLen: 0 };
      // Recentre on the finger if it landed far from the anchor (floating stick).
      if (Math.hypot(e.clientX - cx, e.clientY - cy) > this.stickRadius() * 1.4) {
        this.aim.baseX = e.clientX;
        this.aim.baseY = e.clientY;
      }
      this.updateStick(this.aim, e.clientX, e.clientY);
    }
    this.renderSticks();
  }

  private onMovePtr(e: PointerEvent): void {
    if (this.move && e.pointerId === this.move.id) this.updateStick(this.move, e.clientX, e.clientY);
    else if (this.aim && e.pointerId === this.aim.id) this.updateStick(this.aim, e.clientX, e.clientY);
    else return;
    e.preventDefault();
    this.renderSticks();
  }

  private onUp(e: PointerEvent): void {
    const b = this.held.get(e.pointerId);
    if (b) {
      this.held.delete(e.pointerId);
      this.buttons[b].classList.remove('down');
      if (b === 'fire') this.fireHeld = false;
    }
    if (this.move && e.pointerId === this.move.id) this.move = null;
    if (this.aim && e.pointerId === this.aim.id) {
      const quick = performance.now() - this.aim.startT < TAP_TIME && this.aim.maxLen < 0.35;
      if (quick && settings.value.controlScheme === 'twinstick') this.queueAutoShot();
      this.aim = null;
    }
    this.renderSticks();
  }

  private updateStick(s: Stick, x: number, y: number): void {
    const r = this.stickRadius();
    s.x = x;
    s.y = y;
    let dx = (x - s.baseX) / r;
    let dy = (y - s.baseY) / r;
    const l = Math.hypot(dx, dy);
    if (l > 1) {
      // Drag the base along so the stick never "hits a wall".
      s.baseX += (dx / l) * (l - 1) * r;
      s.baseY += (dy / l) * (l - 1) * r;
      dx /= l;
      dy /= l;
    }
    const m = Math.hypot(dx, dy);
    s.maxLen = Math.max(s.maxLen, m);
    // Deadzone + sensitivity response curve.
    const sens = settings.value.aimSensitivity;
    const k = m < DEADZONE ? 0 : Math.min(1, Math.pow((m - DEADZONE) / (1 - DEADZONE), 1 / sens));
    s.vx = m > 0 ? (dx / m) * k : 0;
    s.vy = m > 0 ? (dy / m) * k : 0;
  }

  private renderSticks(): void {
    const r = this.stickRadius();
    const place = (el: HTMLElement, knob: HTMLElement, s: Stick | null, fixed: boolean) => {
      if (!s) {
        el.classList.remove('engaged');
        if (!fixed) el.style.transform = '';
        knob.style.transform = '';
        return;
      }
      el.classList.add('engaged');
      if (!fixed) el.style.transform = `translate(${s.baseX}px, ${s.baseY}px)`;
      knob.style.transform = `translate(${s.vx * r * 0.85}px, ${s.vy * r * 0.85}px)`;
    };
    place(this.moveEl, this.moveKnob, this.move, false);
    place(this.aimEl, this.aimKnob, this.aim, true);
  }

  private queueAutoShot(): void {
    this.autoBurstUntil = performance.now() + 340;
    this.autoRail = true;
  }

  private onKey(e: KeyboardEvent, down: boolean): void {
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
    const k = e.code;
    if (down) {
      if (this.keys.has(k)) return;
      this.keys.add(k);
      this.setTouchMode(false);
      if (k === 'Space' || k === 'ShiftLeft' || k === 'ShiftRight') this.pending.dash = true;
      if (k === 'KeyQ') this.pending.ability = true;
      if (k === 'KeyF' || k === 'KeyR') this.pending.overdrive = true;
      if (k === 'KeyE') this.pending.interact = true;
      if (k === 'Escape' || k === 'KeyP') this.onPause?.();
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) e.preventDefault();
    } else {
      this.keys.delete(k);
    }
  }

  // ------------------------------------------------------------------ per frame
  pollGamepad(): void {
    const pads = navigator.getGamepads?.() ?? [];
    const gp = Array.from(pads).find((p) => p && p.connected);
    if (!gp) return;
    const b = (i: number) => !!gp.buttons[i]?.pressed;
    const edge = (i: number) => b(i) && !this.padPrev[i];
    if (edge(0) || edge(6)) this.pending.dash = true;
    if (edge(4)) this.pending.ability = true;
    if (edge(5) || edge(3)) this.pending.overdrive = true;
    if (edge(2)) this.pending.interact = true;
    if (edge(9)) this.onPause?.();
    this.padPrev = gp.buttons.map((x) => x.pressed);
    this.padAimX = gp.axes[2] ?? 0;
    this.padAimY = gp.axes[3] ?? 0;
  }

  private gamepadMove(): [number, number, boolean] {
    const pads = navigator.getGamepads?.() ?? [];
    const gp = Array.from(pads).find((p) => p && p.connected);
    if (!gp) return [0, 0, false];
    const x = gp.axes[0] ?? 0;
    const y = gp.axes[1] ?? 0;
    const m = Math.hypot(x, y);
    const fire = (gp.buttons[7]?.value ?? 0) > 0.3;
    if (m < 0.18) return [0, 0, fire];
    return [x, -y, fire];
  }

  /** Builds the command for the next simulation tick. */
  sample(w: World, me: Player | undefined): InputCmd {
    const c = this.cmd;
    c.moveX = c.moveY = c.aimX = c.aimY = 0;
    c.fire = false;
    c.dash = this.pending.dash;
    c.ability = this.pending.ability;
    c.overdrive = this.pending.overdrive;
    c.interact = this.pending.interact;
    this.pending.dash = this.pending.ability = this.pending.overdrive = this.pending.interact = false;
    this.ui.aiming = false;
    this.ui.firing = false;
    this.ui.autoTarget = null;
    if (!this.enabled || !me || !me.alive) return c;

    // ---- movement
    let mx = 0;
    let my = 0;
    if (this.move) {
      mx = this.move.vx;
      my = -this.move.vy;
    }
    // Physical key codes: WASD on QWERTY is ZQSD on AZERTY automatically.
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) my += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) my -= 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) mx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) mx += 1;
    const [gx, gy, gpFire] = this.gamepadMove();
    mx += gx;
    my += gy;
    const ml = Math.hypot(mx, my);
    if (ml > 1) {
      mx /= ml;
      my /= ml;
    }
    c.moveX = mx;
    c.moveY = my;

    // ---- aim & fire
    const s = settings.value;
    const def = WEAPONS[me.weapon];
    const now = performance.now();
    let aimAngle: number | null = null;
    let fire = false;
    const facing = Math.hypot(mx, my) > 0.2 ? Math.atan2(my, mx) : me.aim;

    const aimStick = this.aim && Math.hypot(this.aim.vx, this.aim.vy) > 0.25 ? this.aim : null;
    const padAim = Math.hypot(this.padAimX, this.padAimY) > 0.3;
    const mouseRecent = !this.touchMode && now - this.mouseActiveAt < 2500 && this.screenToSim;
    if (aimStick) {
      aimAngle = assistAim(w, me, Math.atan2(-aimStick.vy, aimStick.vx), s.aimAssist);
      fire = s.controlScheme === 'twinstick' || this.fireHeld;
    } else if (padAim) {
      aimAngle = assistAim(w, me, Math.atan2(-this.padAimY, this.padAimX), s.aimAssist * 1.2);
      fire = gpFire;
    } else if (mouseRecent) {
      const p = this.screenToSim!(this.mouseX, this.mouseY);
      if (p) aimAngle = Math.atan2(p.y - me.y, p.x - me.x);
      fire = this.mouseDown;
    }

    // Auto-aim: assisted FIRE button, twin-stick tap, or gamepad trigger without aim.
    const autoBurst = now < this.autoBurstUntil || (this.autoRail && def.charge && me.charge >= 0);
    const autoHeld = (this.fireHeld && (s.controlScheme === 'assisted' || !aimStick)) || (gpFire && !padAim) || autoBurst;
    if (autoHeld && aimAngle === null) {
      const target = pickAutoTarget(w, me, facing);
      this.ui.autoTarget = target;
      aimAngle = target ? leadAngle(me, target) : facing;
      if (def.charge) {
        // Assisted charge weapon: charge to full, then release one shot.
        const full = me.charge >= def.charge.time;
        fire = !full;
        if (full) {
          this.autoRail = false;
          this.autoBurstUntil = 0;
        }
      } else {
        fire = true;
      }
    } else if (!autoBurst) {
      this.autoRail = false;
    }
    if (this.fireHeld && s.controlScheme === 'advanced' && aimStick) fire = true;

    if (aimAngle !== null) {
      c.aimX = Math.cos(aimAngle);
      c.aimY = Math.sin(aimAngle);
      this.ui.aiming = !!(aimStick || padAim || mouseRecent || autoHeld);
      this.ui.aimX = c.aimX;
      this.ui.aimY = c.aimY;
    }
    c.fire = fire;
    this.ui.firing = fire;
    return c;
  }

  /** Updates cooldown rings / availability on the touch buttons. */
  updateVisuals(w: World, me: Player | undefined): void {
    if (!me) return;
    const ch = CHARACTERS[me.character];
    const set = (b: HTMLElement, frac: number, ready: boolean) => {
      b.style.setProperty('--cd', String(clamp(frac, 0, 1)));
      b.classList.toggle('ready', ready);
    };
    const dashFrac = me.dashCharges > 0 ? 1 : 1 - Math.max(0, me.dashRecharge) / w.cfg.movement.dashCooldown;
    set(this.buttons.dash, dashFrac, me.dashCharges > 0);
    const pips = this.buttons.dash.querySelector('.tbtn-pips') as HTMLElement;
    pips.textContent = ch.dashCharges > 1 ? '•'.repeat(me.dashCharges) : '';
    set(this.buttons.ability, 1 - me.abilityCooldown / ch.ability.cooldown, me.abilityCooldown <= 0);
    set(this.buttons.overdrive, me.overdriveTimer > 0 ? me.overdriveTimer / w.cfg.overdrive.duration : me.overdrive / 100, me.overdrive >= 100);
    this.buttons.overdrive.classList.toggle('active', me.overdriveTimer > 0);
    const pod = w.podInReach(me);
    this.buttons.interact.classList.toggle('show', !!pod);
    if (pod?.weapon) this.buttons.interact.dataset.weapon = pod.weapon;
  }

  dispose(): void {
    this.unsub();
    for (const c of this.cleanups) c();
    this.root.remove();
  }
}
