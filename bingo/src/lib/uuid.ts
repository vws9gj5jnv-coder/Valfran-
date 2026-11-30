/**
 * Identifiant aléatoire (UUID v4).
 * crypto.randomUUID() n'existe que dans un contexte sécurisé (HTTPS ou localhost). Un téléphone qui
 * ouvre le site par l'adresse de l'ordinateur sur le réseau local (http://192.168…) n'y a pas accès :
 * on construit alors l'identifiant avec crypto.getRandomValues(), disponible partout.
 */
export function newId(): string {
  // eslint-disable-next-line no-restricted-properties -- seul endroit autorisé, avec repli ci-dessous
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; // version 4
  b[8] = (b[8] & 0x3f) | 0x80; // variante RFC 4122
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
