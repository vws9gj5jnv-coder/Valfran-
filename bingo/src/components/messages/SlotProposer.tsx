'use client';

import { useState } from 'react';
import { proposeSlot } from '@/app/actions';
import { ActionButton } from '@/components/ui/ActionButton';

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function SlotProposer({ offerId, hint }: { offerId: string; hint?: string }) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState('');
  const [start, setStart] = useState('10:00');
  const [end, setEnd] = useState('11:00');
  const [place, setPlace] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (!open) {
    return (
      <button type="button" className="btn btn-primary btn-sm" onClick={() => setOpen(true)}>
        Proposer un créneau
      </button>
    );
  }
  return (
    <div className="w-full rounded-md bg-ivoire p-4">
      {hint ? <p className="mb-3 text-sm text-encre-2">{hint}</p> : null}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1.4fr_1fr_1fr]">
        <div className="col-span-2 sm:col-span-1">
          <label className="field-label text-sm" htmlFor="rdv-date">
            Jour
          </label>
          <input id="rdv-date" type="date" min={today()} className="input" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div>
          <label className="field-label text-sm" htmlFor="rdv-debut">
            De
          </label>
          <input id="rdv-debut" type="time" step={900} className="input" value={start} onChange={(e) => setStart(e.target.value)} />
        </div>
        <div>
          <label className="field-label text-sm" htmlFor="rdv-fin">
            À
          </label>
          <input id="rdv-fin" type="time" step={900} className="input" value={end} onChange={(e) => setEnd(e.target.value)} />
        </div>
      </div>
      <label className="field-label mt-3 text-sm" htmlFor="rdv-lieu">
        Lieu <span className="font-normal text-encre-3">(facultatif, visible seulement par l’autre participant)</span>
      </label>
      <input id="rdv-lieu" className="input" maxLength={200} placeholder="Ex. parking de la mairie" value={place} onChange={(e) => setPlace(e.target.value)} />
      {error ? (
        <p className="field-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="mt-3 flex flex-wrap items-start gap-2">
        <ActionButton
          className="btn btn-primary btn-sm"
          action={async () => {
            if (!date) {
              setError('Choisissez un jour.');
              return { ok: false, error: 'Choisissez un jour.' };
            }
            if (end <= start) {
              setError('L’heure de fin doit suivre l’heure de début.');
              return { ok: false, error: 'L’heure de fin doit suivre l’heure de début.' };
            }
            setError(null);
            return proposeSlot(offerId, new Date(`${date}T${start}`).toISOString(), new Date(`${date}T${end}`).toISOString(), place);
          }}
          onDone={() => setOpen(false)}
        >
          Envoyer la proposition
        </ActionButton>
        <button type="button" className="btn-quiet !min-h-10 text-sm" onClick={() => setOpen(false)}>
          Annuler
        </button>
      </div>
    </div>
  );
}
