/** Formats français : euros, kilomètres, dates (fuseau Europe/Paris). */

const TZ = 'Europe/Paris';

const eurosWhole = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const eurosCents = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2 });

export function formatEuros(cents: number | null | undefined): string {
  if (cents == null || Number.isNaN(cents)) return '—';
  return cents % 100 === 0 ? eurosWhole.format(cents / 100) : eurosCents.format(cents / 100);
}

/** Budget d'un acheteur : « jusqu'à 120 € ». */
export function formatBudget(cents: number): string {
  return `jusqu'à ${formatEuros(cents)}`;
}

/** Convertit une saisie libre (« 120 », « 120,50 », « 1 200 € ») en centimes. */
export function parseEurosToCents(input: string): number | null {
  const cleaned = input.replace(/[\s  €]/g, '').replace(',', '.');
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(cleaned)) return null;
  return Math.round(Number(cleaned) * 100);
}

export function centsToInput(cents: number | null | undefined): string {
  if (cents == null) return '';
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2).replace('.', ',');
}

export function formatKm(km: number | null | undefined): string {
  if (km == null || Number.isNaN(km)) return '';
  if (km < 1) return 'moins de 1 km';
  return `${Math.round(km)} km`;
}

/** « À 18 km », « À moins de 1 km ». */
export function formatDistance(km: number | null | undefined): string {
  if (km == null || Number.isNaN(km)) return '';
  return km < 1 ? 'À moins de 1 km' : `À ${Math.round(km)} km`;
}

const dayMonth = new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' });
const dayMonthShort = new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, day: 'numeric', month: 'long' });
const dayMonthYear = new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, day: 'numeric', month: 'long', year: 'numeric' });
const monthYear = new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, month: 'long', year: 'numeric' });
const timeFmt = new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });

function toDate(d: string | Date): Date {
  return typeof d === 'string' ? new Date(d) : d;
}

/** « 10 h », « 10 h 30 ». */
export function formatTime(d: string | Date): string {
  const [h, m] = timeFmt.format(toDate(d)).split(':');
  return m === '00' ? `${Number(h)} h` : `${Number(h)} h ${m}`;
}

function firstDay(text: string): string {
  return text.replace(/^(\D*?)\b1 /, '$11er ');
}

/** « samedi 7 décembre ». */
export function formatDay(d: string | Date): string {
  return firstDay(dayMonth.format(toDate(d)));
}

/** « samedi 7 décembre à 10 h 30 ». */
export function formatDateTime(d: string | Date): string {
  return `${formatDay(d)} à ${formatTime(d)}`;
}

/** « 7 décembre » ou « 7 décembre 2025 » si l'année diffère. */
export function formatShortDate(d: string | Date, now = new Date()): string {
  const date = toDate(d);
  const sameYear = date.getFullYear() === now.getFullYear();
  return firstDay((sameYear ? dayMonthShort : dayMonthYear).format(date));
}

export function formatMonthYear(d: string | Date): string {
  return monthYear.format(toDate(d));
}

/** Créneau : « samedi 7 décembre, 10 h – 12 h ». */
export function formatSlot(start: string | Date, end: string | Date): string {
  return `${formatDay(start)}, ${formatTime(start)} – ${formatTime(end)}`;
}

/** Fraîcheur d'une demande : « il y a 2 h », « hier », « il y a 3 jours ». */
export function formatFreshness(d: string | Date, now = new Date()): string {
  const date = toDate(d);
  const minutes = Math.max(0, Math.round((now.getTime() - date.getTime()) / 60000));
  if (minutes < 2) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  const days = Math.round(hours / 24);
  if (days === 1) return 'hier';
  if (days < 7) return `il y a ${days} jours`;
  if (days < 30) {
    const weeks = Math.round(days / 7);
    return weeks === 1 ? 'il y a 1 semaine' : `il y a ${weeks} semaines`;
  }
  return `le ${formatShortDate(date, now)}`;
}

/** Délai restant avant la fin d'une recherche. */
export function formatRemaining(expiresAt: string | Date, now = new Date()): { label: string; expired: boolean; soon: boolean } {
  const date = toDate(expiresAt);
  const ms = date.getTime() - now.getTime();
  if (ms <= 0) return { label: 'Recherche terminée', expired: true, soon: false };
  const days = Math.ceil(ms / 86400000);
  if (days <= 1) return { label: "Se termine aujourd'hui", expired: false, soon: true };
  if (days <= 3) return { label: `Se termine dans ${days} jours`, expired: false, soon: true };
  return { label: `Jusqu'au ${formatShortDate(date, now)}`, expired: false, soon: false };
}

export function plural(n: number, one: string, many: string): string {
  return `${n} ${n > 1 ? many : one}`;
}

/** Première lettre en majuscule (sans toucher au reste). */
export function capitalize(text: string): string {
  return text ? text.charAt(0).toLocaleUpperCase('fr-FR') + text.slice(1) : text;
}

/** « Camille D. » à partir d'un nom affiché. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return parts
    .slice(0, 2)
    .map((p) => p.charAt(0).toLocaleUpperCase('fr-FR'))
    .join('');
}
