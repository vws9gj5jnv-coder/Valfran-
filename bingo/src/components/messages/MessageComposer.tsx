'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { sendMessage } from '@/app/actions';
import { Icon } from '@/components/Icon';

/** Saisie d'un message. Le brouillon survit à un rechargement ou à une coupure réseau. */
export function MessageComposer({ conversationId, otherName, disabled }: { conversationId: string; otherName: string; disabled?: string | null }) {
  const router = useRouter();
  const key = `bingo:message:${conversationId}`;
  const [body, setBody] = useState('');
  const [address, setAddress] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    try {
      // Brouillon local restauré après l'hydratation (sessionStorage n'existe pas côté serveur).
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setBody(sessionStorage.getItem(key) ?? '');
    } catch {
      // ignoré
    }
  }, [key]);
  useEffect(() => {
    try {
      if (body) sessionStorage.setItem(key, body);
      else sessionStorage.removeItem(key);
    } catch {
      // ignoré
    }
  }, [body, key]);

  if (disabled) {
    return <p className="py-3 text-center text-sm text-encre-3">{disabled}</p>;
  }

  function submit(e?: React.FormEvent) {
    e?.preventDefault();
    const text = body.trim();
    if (!text) return;
    setError(null);
    start(async () => {
      try {
        const r = await sendMessage(conversationId, text, address ? 'address' : 'text');
        if (r.ok) {
          setBody('');
          setAddress(false);
          router.refresh();
        } else {
          setError(r.error);
        }
      } catch {
        setError('La connexion a été interrompue. Votre message est conservé : réessayez.');
      }
    });
  }

  return (
    <form onSubmit={submit} className="py-3">
      {address ? (
        <p className="mb-2 flex items-center gap-2 text-sm text-encre-2">
          <Icon name="lock" className="size-4" />
          Adresse visible uniquement par {otherName}.
        </p>
      ) : null}
      <div className="flex items-end gap-2">
        <label htmlFor="message" className="sr-only">
          {address ? 'Adresse de la remise' : `Message à ${otherName}`}
        </label>
        <textarea
          id="message"
          rows={1}
          className="input max-h-40 min-h-12 flex-1 resize-none py-3"
          placeholder={address ? 'Ex. 12 rue des Jardins, portail vert' : `Écrire à ${otherName}…`}
          value={body}
          maxLength={2000}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !('ontouchstart' in window)) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <button type="submit" className="btn btn-primary size-12 shrink-0 !p-0" disabled={pending || !body.trim()} aria-label="Envoyer">
          <Icon name="send" className="size-5" />
        </button>
      </div>
      <div className="mt-1 flex items-center justify-between">
        <button type="button" className="inline-flex min-h-10 items-center gap-1.5 text-sm text-encre-2 hover:text-encre" onClick={() => setAddress((a) => !a)} aria-pressed={address}>
          <Icon name="pin" className="size-4" />
          {address ? 'Écrire un message normal' : 'Partager une adresse en privé'}
        </button>
        {error ? (
          <p className="text-sm font-medium text-brique" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </form>
  );
}
