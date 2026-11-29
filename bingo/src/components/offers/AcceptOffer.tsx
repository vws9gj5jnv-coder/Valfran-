'use client';

import { useState } from 'react';
import { acceptOffer, declineOffer } from '@/app/actions';
import { ActionButton } from '@/components/ui/ActionButton';
import { formatSlot } from '@/lib/format';

/** Accepter (avec choix d'un créneau proposé) ou décliner une offre. */
export function AcceptOffer({ offerId, slots, sellerName, now }: { offerId: string; slots: { start: string; end: string }[]; sellerName: string; now: number }) {
  const future = slots.map((s, i) => ({ ...s, i })).filter((s) => new Date(s.start).getTime() > now);
  const [slot, setSlot] = useState<number | null>(future.length ? future[0].i : null);
  return (
    <div className="space-y-4">
      {future.length ? (
        <fieldset>
          <legend className="text-sm font-semibold">Créneaux proposés par {sellerName}</legend>
          <div className="mt-2 space-y-1">
            {future.map((s) => (
              <label key={s.i} className="flex min-h-11 cursor-pointer items-center gap-3">
                <input type="radio" name={`slot-${offerId}`} className="size-5 accent-[var(--color-sapin)]" checked={slot === s.i} onChange={() => setSlot(s.i)} />
                {formatSlot(s.start, s.end)}
              </label>
            ))}
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-encre-2">
              <input type="radio" name={`slot-${offerId}`} className="size-5 accent-[var(--color-sapin)]" checked={slot === null} onChange={() => setSlot(null)} />
              J’en conviendrai dans la messagerie
            </label>
          </div>
        </fieldset>
      ) : null}
      <div className="flex flex-wrap items-start gap-3">
        <ActionButton action={() => acceptOffer(offerId, slot)} className="btn btn-primary" pendingLabel="Réservation…">
          Accepter cette offre
        </ActionButton>
        <ActionButton
          action={() => declineOffer(offerId, null)}
          className="btn btn-quiet"
          confirmLabel="Décliner"
          confirmText="Décliner cette offre ?"
        >
          Décliner
        </ActionButton>
      </div>
      <p className="text-sm text-encre-3">Accepter réserve l’objet et votre demande. Les autres offres restent en attente au cas où la remise serait annulée.</p>
    </div>
  );
}
