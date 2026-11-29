'use client';

import { useState } from 'react';
import { leaveReview } from '@/app/actions';
import { ActionButton } from '@/components/ui/ActionButton';

const LABELS = ['Décevant', 'Moyen', 'Bien', 'Très bien', 'Parfait'];

export function ReviewForm({ offerId, otherName }: { offerId: string; otherName: string }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  return (
    <div className="space-y-3">
      <fieldset>
        <legend className="font-semibold">Comment s’est passé l’échange avec {otherName} ?</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {LABELS.map((l, i) => (
            <label key={l} className="choice !px-3">
              <input type="radio" name={`note-${offerId}`} checked={rating === i + 1} onChange={() => setRating(i + 1)} />
              <span className="tabular">{i + 1}</span>
              <span className="hidden sm:inline">· {l}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <label htmlFor={`avis-${offerId}`} className="sr-only">
        Commentaire
      </label>
      <textarea id={`avis-${offerId}`} className="input" maxLength={600} placeholder="Un mot sur l’objet et la remise (facultatif)" value={comment} onChange={(e) => setComment(e.target.value)} />
      <ActionButton
        className="btn btn-primary btn-sm"
        action={async () => (rating ? leaveReview(offerId, rating, comment) : { ok: false, error: 'Choisissez une note de 1 à 5.' })}
      >
        Publier mon avis
      </ActionButton>
    </div>
  );
}
