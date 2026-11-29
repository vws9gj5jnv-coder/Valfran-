/**
 * Heure courante pour les composants serveur : ils sont rendus une fois par requête,
 * la valeur est donc stable pendant le rendu et transmise telle quelle au navigateur.
 */
export function requestTime(): number {
  return Date.now();
}
