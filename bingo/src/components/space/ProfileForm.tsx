'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { updateProfile } from '@/app/actions';
import { CommuneInput } from '@/components/location/CommuneInput';
import { rememberPlace, type Place } from '@/lib/location';

export function ProfileForm({ initial }: { initial: { displayName: string; place: Place | null; bio: string } }) {
  const router = useRouter();
  const [name, setName] = useState(initial.displayName);
  const [place, setPlace] = useState<Place | null>(initial.place);
  const [bio, setBio] = useState(initial.bio);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="max-w-xl space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await updateProfile({ displayName: name, communeInsee: place?.insee ?? null, bio });
          setMsg(r.ok ? { ok: true, text: r.message ?? 'Enregistré.' } : { ok: false, text: r.error });
          if (r.ok) {
            if (place) rememberPlace(place);
            router.refresh();
          }
        });
      }}
    >
      <div>
        <label htmlFor="p-nom" className="field-label">
          Prénom ou pseudo
        </label>
        <input id="p-nom" className="input" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
        <p className="field-help">Affiché sur votre profil public.</p>
      </div>
      <CommuneInput value={place} onChange={setPlace} label="Commune" />
      <div>
        <label htmlFor="p-bio" className="field-label">
          Quelques mots <span className="font-normal text-encre-3">(facultatif)</span>
        </label>
        <textarea id="p-bio" className="input" maxLength={500} value={bio} onChange={(e) => setBio(e.target.value)} />
      </div>
      <button type="submit" className="btn btn-primary" disabled={pending}>
        {pending ? 'Enregistrement…' : 'Enregistrer'}
      </button>
      {msg ? (
        <p className={`text-sm ${msg.ok ? 'text-sapin' : 'font-medium text-brique'}`} role="status">
          {msg.text}
        </p>
      ) : null}
    </form>
  );
}
