/**
 * Localisation. No UI string lives in game logic: everything goes through
 * t(key). Locales are type-checked against the English source dictionary,
 * so a missing translation is a compile error. The language can be chosen
 * independently of the device language (settings.language).
 */
import { en, type Dict, type I18nKey } from './en';
import { fr } from './fr';
import { es } from './es';
import { de } from './de';
import { pt } from './pt';
import { it } from './it';

export type LocaleId = 'en' | 'fr' | 'es' | 'de' | 'pt' | 'it';
export type { I18nKey };

export const LOCALES: Record<LocaleId, { name: string; dict: Dict }> = {
  en: { name: 'English', dict: en },
  fr: { name: 'Français', dict: fr },
  es: { name: 'Español', dict: es },
  de: { name: 'Deutsch', dict: de },
  pt: { name: 'Português', dict: pt },
  it: { name: 'Italiano', dict: it },
};

let current: LocaleId = 'en';
let dict: Dict = en;

export function detectLocale(): LocaleId {
  const langs = typeof navigator !== 'undefined' ? navigator.languages ?? [navigator.language] : [];
  for (const l of langs) {
    const code = l.slice(0, 2).toLowerCase() as LocaleId;
    if (code in LOCALES) return code;
  }
  return 'en';
}

export function setLocale(id: LocaleId | 'auto'): void {
  current = id === 'auto' ? detectLocale() : id;
  dict = LOCALES[current].dict;
  if (typeof document !== 'undefined') document.documentElement.lang = current;
}

export function locale(): LocaleId {
  return current;
}

export function t(key: I18nKey, params?: Record<string, string | number>): string {
  let s = dict[key] ?? en[key] ?? key;
  if (params) for (const [k, v] of Object.entries(params)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

export function fmtNumber(n: number): string {
  try {
    return new Intl.NumberFormat(current).format(Math.round(n));
  } catch {
    return String(Math.round(n));
  }
}
