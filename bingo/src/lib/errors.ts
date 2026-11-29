/** Messages d'erreur en français, utiles et sans jargon. */

type MaybeError = { message?: string; code?: string; hint?: string; name?: string; status?: number } | null | undefined;

export const OFFLINE_MESSAGE =
  'La connexion a été interrompue. Vos informations sont conservées sur cet appareil : réessayez dans un instant.';

export function isNetworkError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const e = error as MaybeError;
  const msg = (e?.message ?? '').toLowerCase();
  return (
    e?.name === 'TypeError' ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('fetch failed')
  );
}

/** Erreurs levées par nos fonctions SQL : message déjà rédigé en français, code dans « hint ». */
export function errorCode(error: unknown): string | null {
  const e = error as MaybeError;
  return e?.hint && /^[A-Z_]+$/.test(e.hint) ? e.hint : null;
}

export function frenchError(error: unknown, fallback = 'Une erreur est survenue. Réessayez dans un instant.'): string {
  if (!error) return fallback;
  if (isNetworkError(error)) return OFFLINE_MESSAGE;
  const e = error as MaybeError;
  if (errorCode(error) && e?.message) return e.message;
  const msg = e?.message ?? '';
  if (/invalid login credentials/i.test(msg)) return 'Adresse e-mail ou mot de passe incorrect.';
  if (/email not confirmed/i.test(msg)) return 'Confirmez votre adresse e-mail grâce au lien reçu, puis connectez-vous.';
  if (/user already registered|already been registered/i.test(msg)) return 'Un compte existe déjà avec cette adresse. Connectez-vous ou récupérez votre accès.';
  if (/password should be at least|weak password/i.test(msg)) return 'Choisissez un mot de passe d’au moins 8 caractères.';
  if (/rate limit|too many requests/i.test(msg) || e?.status === 429) return 'Trop de tentatives. Patientez quelques minutes avant de réessayer.';
  if (/jwt expired|invalid jwt|session/i.test(msg)) return 'Votre session a expiré. Reconnectez-vous pour continuer.';
  if (/payload too large|exceeded the maximum allowed size|entity too large/i.test(msg)) return 'Cette photo est trop lourde. Choisissez une image plus légère.';
  if (/mime type|invalid_mime_type/i.test(msg)) return 'Format de photo non pris en charge. Utilisez une image JPEG, PNG ou WebP.';
  if (e?.code === '23505') return 'Cette action a déjà été enregistrée.';
  if (e?.code === '42501') return 'Vous n’avez pas accès à cette action.';
  return fallback;
}
