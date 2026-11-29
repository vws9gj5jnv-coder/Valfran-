'use client';

import { useState, useTransition } from 'react';
import { updateNotifyPrefs } from '@/app/actions';

const ITEMS = [
  { key: 'offer_received', label: 'Offre reçue', hint: 'Quand une personne propose un objet pour votre demande' },
  { key: 'offer_update', label: 'Réponse à une offre', hint: 'Acceptation, refus, annulation, confirmation de remise' },
  { key: 'message', label: 'Nouveau message', hint: 'Regroupés par conversation tant que vous ne les avez pas lus' },
  { key: 'appointment', label: 'Rendez-vous', hint: 'Créneau proposé, confirmé, modifié ou annulé' },
  { key: 'closet_match', label: 'Correspondance avec mon placard', hint: 'Une nouvelle demande correspond à un objet rangé' },
];

export function NotifyPrefs({ initial }: { initial: Record<string, boolean> }) {
  const [prefs, setPrefs] = useState(initial);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  function toggle(key: string, value: boolean) {
    const next = { ...prefs, [key]: value };
    setPrefs(next);
    start(async () => {
      const r = await updateNotifyPrefs(next);
      setMsg(r.ok ? 'Préférences enregistrées.' : r.error);
    });
  }
  return (
    <fieldset>
      <legend className="font-display text-xl font-bold">Me prévenir pour</legend>
      <ul className="mt-3 divide-y divide-trait border-y border-trait">
        {ITEMS.map((i) => (
          <li key={i.key}>
            <label className="flex min-h-14 cursor-pointer items-center justify-between gap-4 py-3">
              <span>
                <span className="block font-medium">{i.label}</span>
                <span className="block text-sm text-encre-3">{i.hint}</span>
              </span>
              <input type="checkbox" className="size-6 shrink-0 accent-[var(--color-sapin)]" checked={prefs[i.key] !== false} onChange={(e) => toggle(i.key, e.target.checked)} />
            </label>
          </li>
        ))}
      </ul>
      <p className="mt-2 min-h-5 text-sm text-encre-3" role="status">
        {pending ? 'Enregistrement…' : msg}
      </p>
    </fieldset>
  );
}
