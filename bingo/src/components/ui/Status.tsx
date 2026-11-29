/** Statut lisible et action suivante, en texte (sans badge décoratif). */
export function StatusLine({ label, tone = 'neutral', next }: { label: string; tone?: 'neutral' | 'ok' | 'wait' | 'warn' | 'done'; next?: string }) {
  const color = tone === 'ok' ? 'text-sapin' : tone === 'wait' ? 'text-ocre' : tone === 'warn' ? 'text-brique' : tone === 'done' ? 'text-encre-3' : 'text-encre-2';
  const dot = tone === 'ok' ? 'bg-sapin' : tone === 'wait' ? 'bg-ocre' : tone === 'warn' ? 'bg-brique' : 'bg-trait-fort';
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-sm">
      <span className={`inline-flex items-center gap-1.5 font-semibold ${color}`}>
        <span className={`size-2 rounded-full ${dot}`} aria-hidden="true" />
        {label}
      </span>
      {next ? <span className="text-encre-2">· {next}</span> : null}
    </p>
  );
}

export function offerStatus(status: string, role: 'buyer' | 'seller', reason?: string | null): { label: string; tone: 'neutral' | 'ok' | 'wait' | 'warn' | 'done'; next?: string } {
  switch (status) {
    case 'pending':
      return role === 'buyer'
        ? { label: 'Offre reçue', tone: 'wait', next: 'Comparez, puis acceptez ou déclinez' }
        : { label: 'En attente de réponse', tone: 'wait', next: 'L’acheteur compare les offres' };
    case 'on_hold':
      return reason === 'item_reserved'
        ? { label: 'En attente', tone: 'neutral', next: 'Cet objet est réservé pour une autre remise' }
        : { label: 'En attente', tone: 'neutral', next: role === 'buyer' ? 'Vous avez réservé un autre objet' : 'L’acheteur a réservé un autre objet' };
    case 'accepted':
      return { label: 'Acceptée · objet réservé', tone: 'ok', next: 'Convenez d’un créneau, puis confirmez la remise' };
    case 'completed':
      return { label: 'Remise effectuée', tone: 'done', next: 'Laissez un avis si ce n’est pas fait' };
    case 'declined':
      return { label: 'Déclinée', tone: 'done', next: reason === 'request_fulfilled' ? 'La demande a trouvé son objet' : undefined };
    case 'withdrawn':
      return { label: 'Retirée', tone: 'done' };
    case 'cancelled':
      return { label: 'Remise annulée', tone: 'warn', next: 'La demande et l’objet sont de nouveau disponibles' };
    default:
      return { label: status, tone: 'neutral' };
  }
}
