'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import { CommuneInput } from '@/components/location/CommuneInput';
import { LocateButton } from '@/components/location/LocateButton';
import { placeLabel, rememberPlace, type Place } from '@/lib/location';

/** Commune de référence du visiteur, modifiable sans compte. */
export function LocationControl({ place, compact = false }: { place: Place | null; compact?: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState(!place);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);

  function apply(p: Place | null) {
    if (!p) return;
    rememberPlace(p);
    setMessage(null);
    setEditing(false);
    startTransition(() => router.refresh());
  }

  if (!editing && place) {
    return (
      <p className={`flex flex-wrap items-center gap-x-2 text-encre-2 ${compact ? 'text-sm' : ''}`} aria-live="polite">
        <span>
          Autour de <strong className="font-semibold text-encre">{placeLabel(place)}</strong>
          {pending ? ' · mise à jour…' : ''}
        </span>
        <button type="button" className="btn-quiet !min-h-9 !px-1 text-sm font-medium" onClick={() => setEditing(true)}>
          Changer de commune
        </button>
      </p>
    );
  }

  return (
    <div className="w-full max-w-xl">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="flex-1">
          <CommuneInput
            value={null}
            onChange={apply}
            label="Votre commune"
            placeholder="Ex. Remiremont ou 88200"
            inputRef={inputRef}
          />
        </div>
        <LocateButton
          className="btn btn-secondary"
          onLocated={apply}
          onError={(m) => {
            setMessage(m);
            inputRef.current?.focus();
          }}
        />
      </div>
      <p className="mt-2 min-h-5 text-sm text-encre-3" role="status" aria-live="polite">
        {message ?? (place ? (
          <button type="button" className="link" onClick={() => setEditing(false)}>
            Garder {place.name}
          </button>
        ) : 'Les distances sont calculées depuis le centre de la commune.')}
      </p>
    </div>
  );
}
