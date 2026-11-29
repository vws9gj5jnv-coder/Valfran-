'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition, type ReactNode } from 'react';
import type { ActionResult } from '@/app/actions';

/**
 * Bouton qui déclenche une action serveur, avec confirmation en place pour les actions
 * irréversibles et message d'erreur lisible.
 */
export function ActionButton({
  action,
  children,
  className = 'btn btn-secondary btn-sm',
  confirmLabel,
  confirmText,
  pendingLabel,
  onDone,
  refresh = true,
  redirectTo,
}: {
  action: () => Promise<ActionResult>;
  children: ReactNode;
  className?: string;
  confirmLabel?: string;
  confirmText?: string;
  pendingLabel?: string;
  onDone?: (r: ActionResult) => void;
  refresh?: boolean;
  redirectTo?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  function run() {
    setMsg(null);
    start(async () => {
      try {
        const r = await action();
        setConfirming(false);
        if (r.ok) {
          // Quand on change de page, c'est la page d'arrivée qui confirme (ce bouton peut disparaître).
          if (r.message && !redirectTo) setMsg({ ok: true, text: r.message });
          onDone?.(r);
          if (redirectTo) router.push(redirectTo);
          else if (refresh) router.refresh();
        } else {
          setMsg({ ok: false, text: r.error });
        }
      } catch {
        setMsg({ ok: false, text: 'La connexion a été interrompue. Réessayez dans un instant.' });
      }
    });
  }

  return (
    <div className="inline-flex flex-col items-start gap-1.5">
      {confirming ? (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Confirmation">
          {confirmText ? <span className="text-sm font-medium">{confirmText}</span> : null}
          <button type="button" className="btn btn-danger btn-sm" onClick={run} disabled={pending}>
            {pending ? (pendingLabel ?? 'Un instant…') : (confirmLabel ?? 'Confirmer')}
          </button>
          <button type="button" className="btn-quiet !min-h-10 text-sm" onClick={() => setConfirming(false)} disabled={pending}>
            Annuler
          </button>
        </div>
      ) : (
        <button type="button" className={className} disabled={pending} onClick={() => (confirmLabel ? setConfirming(true) : run())}>
          {pending ? (pendingLabel ?? 'Un instant…') : children}
        </button>
      )}
      {msg ? (
        <p className={`text-sm ${msg.ok ? 'text-sapin' : 'font-medium text-brique'}`} role={msg.ok ? 'status' : 'alert'}>
          {msg.text}
        </p>
      ) : null}
    </div>
  );
}
