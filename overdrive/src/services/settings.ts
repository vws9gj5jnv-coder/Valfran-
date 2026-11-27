import type { CharacterId } from '../config/characters';
import { defaultQuality, type QualityId } from '../config/graphics';
import type { WeaponId } from '../config/weapons';
import type { Difficulty } from '../ai/profiles';
import type { LocaleId } from '../i18n';
import { load, save } from './storage';

export type ControlScheme = 'twinstick' | 'assisted' | 'advanced';
export type ColorblindMode = 'off' | 'protan' | 'deutan' | 'tritan';

export interface Settings {
  version: 1;
  language: LocaleId | 'auto';
  quality: QualityId;
  fpsCap: 30 | 60 | 120;
  renderScale: number;
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  voiceVolume: number;
  haptics: boolean;
  controlScheme: ControlScheme;
  leftHanded: boolean;
  buttonScale: number;
  buttonOpacity: number;
  aimSensitivity: number;
  aimAssist: number;
  reduceFlashes: boolean;
  cameraShake: number;
  colorblind: ColorblindMode;
  textScale: number;
  showFps: boolean;
  /** Local-only gameplay telemetry (never sent anywhere in this build). */
  telemetry: boolean;
  tutorialDone: boolean;
  playerName: string;
  character: CharacterId;
  weapon: WeaponId;
  difficulty: Difficulty;
}

const KEY = 'overdrive.settings.v1';

export function defaultSettings(): Settings {
  const q = defaultQuality();
  return {
    version: 1,
    language: 'auto',
    quality: q,
    fpsCap: q === 'economy' ? 30 : 60,
    renderScale: 1,
    masterVolume: 0.9,
    musicVolume: 0.6,
    sfxVolume: 0.9,
    voiceVolume: 0.8,
    haptics: true,
    controlScheme: 'twinstick',
    leftHanded: false,
    buttonScale: 1,
    buttonOpacity: 0.85,
    aimSensitivity: 1,
    aimAssist: 0.5,
    reduceFlashes: false,
    cameraShake: 1,
    colorblind: 'off',
    textScale: 1,
    showFps: false,
    telemetry: true,
    tutorialDone: false,
    playerName: 'PLAYER',
    character: 'bolt',
    weapon: 'vortex',
    difficulty: 'normal',
  };
}

type Listener = (s: Settings) => void;

class SettingsStore {
  private s: Settings;
  private listeners = new Set<Listener>();

  constructor() {
    const stored = load<Partial<Settings>>(KEY, {});
    this.s = { ...defaultSettings(), ...stored, version: 1 };
  }

  get value(): Settings {
    return this.s;
  }

  update(patch: Partial<Settings>): void {
    this.s = { ...this.s, ...patch };
    save(KEY, this.s);
    for (const l of this.listeners) l(this.s);
  }

  reset(): void {
    const keep = { tutorialDone: this.s.tutorialDone, playerName: this.s.playerName };
    this.s = { ...defaultSettings(), ...keep };
    save(KEY, this.s);
    for (const l of this.listeners) l(this.s);
  }

  subscribe(l: Listener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
}

export const settings = new SettingsStore();

/** Colour pairs per colour-vision mode: [opponent, you/ally]. Shapes always differ too. */
export function threatColors(mode: ColorblindMode): { enemy: number; ally: number; enemyCss: string; allyCss: string } {
  switch (mode) {
    case 'protan':
    case 'deutan':
      return { enemy: 0xffb000, ally: 0x35b8ff, enemyCss: '#FFB000', allyCss: '#35B8FF' };
    case 'tritan':
      return { enemy: 0xff4048, ally: 0x4dffdf, enemyCss: '#FF4048', allyCss: '#4DFFDF' };
    default:
      return { enemy: 0xff4048, ally: 0x35b8ff, enemyCss: '#FF4048', allyCss: '#35B8FF' };
  }
}
