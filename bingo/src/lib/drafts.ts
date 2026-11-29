'use client';

/**
 * Brouillons conservés sur l'appareil (IndexedDB, photos comprises) : la saisie survit à un
 * retour en arrière, à une connexion demandée en cours de route ou à une coupure réseau.
 */
import { del, get, set } from 'idb-keyval';

const PREFIX = 'bingo:brouillon:';

export async function saveDraft<T>(key: string, value: T): Promise<void> {
  try {
    await set(PREFIX + key, { savedAt: Date.now(), value });
  } catch {
    try {
      sessionStorage.setItem(PREFIX + key, JSON.stringify({ savedAt: Date.now(), value, noBlobs: true }, (_k, v) => (v instanceof Blob ? undefined : v)));
    } catch {
      // Stockage indisponible (navigation privée) : on continue sans brouillon.
    }
  }
}

export async function loadDraft<T>(key: string, maxAgeDays = 14): Promise<T | null> {
  let entry: { savedAt: number; value: T } | undefined;
  try {
    entry = await get(PREFIX + key);
  } catch {
    entry = undefined;
  }
  if (!entry) {
    try {
      const raw = sessionStorage.getItem(PREFIX + key);
      if (raw) entry = JSON.parse(raw);
    } catch {
      entry = undefined;
    }
  }
  if (!entry) return null;
  if (Date.now() - entry.savedAt > maxAgeDays * 86400000) {
    await clearDraft(key);
    return null;
  }
  return entry.value;
}

export async function clearDraft(key: string): Promise<void> {
  try {
    await del(PREFIX + key);
  } catch {
    // ignoré
  }
  try {
    sessionStorage.removeItem(PREFIX + key);
  } catch {
    // ignoré
  }
}
