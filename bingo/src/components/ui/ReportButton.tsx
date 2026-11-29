'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { Dialog } from '@/components/ui/Dialog';
import { frenchError } from '@/lib/errors';
import { getBrowserSupabase } from '@/lib/supabase/client';

const REASONS = [
  { id: 'arnaque', label: 'Arnaque ou tentative de fraude' },
  { id: 'objet_interdit', label: 'Objet interdit ou dangereux' },
  { id: 'contenu_inapproprie', label: 'Contenu inapproprié' },
  { id: 'harcelement', label: 'Harcèlement ou propos insultants' },
  { id: 'faux_profil', label: 'Faux profil' },
  { id: 'autre', label: 'Autre raison' },
];

/** Signalement d'un contenu à la modération (une demande, une offre, un message, un profil). */
export function ReportButton({
  targetType,
  targetId,
  signedIn,
  label = 'Signaler',
  className = 'inline-flex min-h-11 items-center gap-2 text-sm text-encre-3 hover:text-encre',
}: {
  targetType: 'request' | 'offer' | 'message' | 'profile';
  targetId: string;
  signedIn: boolean;
  label?: string;
  className?: string;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle');
  const [error, setError] = useState<string | null>(null);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!reason) {
      setError('Choisissez un motif.');
      return;
    }
    setState('sending');
    setError(null);
    const { error: err } = await getBrowserSupabase().rpc('report_content', {
      p_target_type: targetType,
      p_target_id: targetId,
      p_reason: reason,
      p_details: details || null,
    });
    if (err) {
      setError(frenchError(err));
      setState('idle');
    } else {
      setState('done');
    }
  }

  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        <Icon name="flag" className="size-4" />
        {label}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Signaler à la modération">
        {!signedIn ? (
          <div className="space-y-4">
            <p>Connectez-vous pour signaler un contenu : cela nous permet de traiter les signalements sérieusement.</p>
            <Link href={`/connexion?suite=${encodeURIComponent(pathname)}`} className="btn btn-primary btn-block">
              Se connecter
            </Link>
          </div>
        ) : state === 'done' ? (
          <div className="space-y-4">
            <p className="font-semibold">Merci, votre signalement a été transmis.</p>
            <p className="text-encre-2">La modération l’examine rapidement. Vous pouvez aussi bloquer ce membre depuis son profil.</p>
            <button type="button" className="btn btn-secondary btn-block" onClick={() => setOpen(false)}>
              Fermer
            </button>
          </div>
        ) : (
          <form onSubmit={send} className="space-y-4">
            <fieldset>
              <legend className="field-label">Motif</legend>
              <div className="mt-1 space-y-1">
                {REASONS.map((r) => (
                  <label key={r.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 hover:bg-creme">
                    <input type="radio" name="reason" value={r.id} checked={reason === r.id} onChange={() => setReason(r.id)} className="size-5 accent-[var(--color-sapin)]" />
                    {r.label}
                  </label>
                ))}
              </div>
            </fieldset>
            <div>
              <label htmlFor="report-details" className="field-label">
                Précisions <span className="font-normal text-encre-3">(facultatif)</span>
              </label>
              <textarea id="report-details" className="input" maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} />
            </div>
            {error ? <p className="field-error" role="alert">{error}</p> : null}
            <button type="submit" className="btn btn-primary btn-block" disabled={state === 'sending'}>
              {state === 'sending' ? 'Envoi…' : 'Envoyer le signalement'}
            </button>
          </form>
        )}
      </Dialog>
    </>
  );
}
