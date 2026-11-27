/**
 * Haptic feedback. Uses the Vibration API where available (Android
 * browsers / WebViews). On iOS Safari the API does not exist; the
 * Capacitor build will route these calls to the native Haptics plugin
 * (see docs/TDD.md §Platform). Every call is a no-op when disabled.
 */
import { settings } from './settings';

export type HapticKind = 'light' | 'shot' | 'heavy' | 'hit' | 'kill' | 'dash' | 'overdrive' | 'extract';

const PATTERNS: Record<HapticKind, number | number[]> = {
  light: 8,
  shot: 6,
  heavy: 18,
  hit: [14, 30, 10],
  kill: [20, 40, 30],
  dash: 10,
  overdrive: [30, 40, 60],
  extract: [25, 50, 25, 50, 60],
};

let last = 0;

export function haptic(kind: HapticKind): void {
  if (!settings.value.haptics) return;
  const nav = navigator as Navigator & { vibrate?: (p: number | number[]) => boolean };
  if (typeof nav.vibrate !== 'function') return;
  const now = performance.now();
  // Throttle tiny pulses so automatic fire does not buzz constantly.
  if ((kind === 'shot' || kind === 'light') && now - last < 90) return;
  last = now;
  try {
    nav.vibrate(PATTERNS[kind]);
  } catch {
    /* some WebViews throw when vibration is blocked by policy */
  }
}
