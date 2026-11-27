/**
 * Local persistence. Every access is guarded: storage can be unavailable
 * (private mode, blocked site data, WebView restrictions) and the game must
 * keep working with in-memory defaults.
 */
const memory = new Map<string, string>();

export function load<T>(key: string, fallback: T): T {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(key);
  } catch {
    raw = memory.get(key) ?? null;
  }
  if (raw === null) raw = memory.get(key) ?? null;
  if (raw === null) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch (err) {
    console.warn(`[storage] corrupted entry "${key}", using defaults`, err);
    return fallback;
  }
}

export function save(key: string, value: unknown): void {
  const raw = JSON.stringify(value);
  memory.set(key, raw);
  try {
    window.localStorage.setItem(key, raw);
  } catch (err) {
    console.warn(`[storage] could not persist "${key}" (kept in memory)`, err);
  }
}

export function remove(key: string): void {
  memory.delete(key);
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* storage unavailable: nothing persisted to remove */
  }
}
