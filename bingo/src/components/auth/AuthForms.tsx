'use client';

import Link from 'next/link';
import { useState } from 'react';
import { CommuneInput } from '@/components/location/CommuneInput';
import { SITE_URL } from '@/lib/env';
import { frenchError } from '@/lib/errors';
import type { Place } from '@/lib/location';
import { safeNext } from '@/lib/safe-redirect';
import { getBrowserSupabase } from '@/lib/supabase/client';

/**
 * Après un changement de session, navigation complète plutôt que router.replace() :
 * le routeur client garde les pages préchargées pendant que la personne était déconnectée,
 * dont la redirection vers /connexion des pages privées. La réutiliser provoquerait une boucle.
 */
function continueWithSession(path: string) {
  window.location.assign(safeNext(path));
}

function Field({
  id,
  label,
  type = 'text',
  value,
  onChange,
  autoComplete,
  help,
  error,
  inputMode,
  minLength,
}: {
  id: string;
  label: string;
  type?: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete?: string;
  help?: string;
  error?: string | null;
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
  minLength?: number;
}) {
  return (
    <div>
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      <input
        id={id}
        name={id}
        type={type}
        className="input"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        inputMode={inputMode}
        minLength={minLength}
        required
        aria-invalid={error ? true : undefined}
        aria-describedby={help ? `${id}-aide` : undefined}
      />
      {help ? (
        <p id={`${id}-aide`} className="field-help">
          {help}
        </p>
      ) : null}
      {error ? <p className="field-error">{error}</p> : null}
    </div>
  );
}

export function SignInForm({ next }: { next: string }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { error: err } = await getBrowserSupabase().auth.signInWithPassword({ email: email.trim(), password });
      if (err) throw err;
      continueWithSession(next);
    } catch (err) {
      setError(frenchError(err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <Field id="email" label="Adresse e-mail" type="email" inputMode="email" autoComplete="email" value={email} onChange={setEmail} />
      <Field id="password" label="Mot de passe" type="password" autoComplete="current-password" value={password} onChange={setPassword} />
      {error ? (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary btn-block" disabled={busy || !email || !password}>
        {busy ? 'Connexion…' : 'Se connecter'}
      </button>
      <p className="text-center">
        <Link href={`/mot-de-passe-oublie${next !== '/espace' ? `?suite=${encodeURIComponent(next)}` : ''}`} className="link text-sm">
          Mot de passe oublié ?
        </Link>
      </p>
    </form>
  );
}

export function SignUpForm({ next }: { next: string }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [place, setPlace] = useState<Place | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2) return setError('Indiquez un prénom ou un pseudo (2 caractères minimum).');
    if (password.length < 8) return setError('Choisissez un mot de passe d’au moins 8 caractères.');
    if (!accepted) return setError('Acceptez les conditions d’utilisation pour créer votre compte.');
    setBusy(true);
    setError(null);
    try {
      const { data, error: err } = await getBrowserSupabase().auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: { display_name: name.trim(), commune_insee: place?.insee ?? null },
          emailRedirectTo: `${SITE_URL}/auth/callback?suite=${encodeURIComponent(next)}`,
        },
      });
      if (err) throw err;
      if (data.session) {
        continueWithSession(next);
      } else {
        setSent(true);
        setBusy(false);
      }
    } catch (err) {
      setError(frenchError(err));
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div className="notice" role="status">
        <p className="font-semibold">Vérifiez votre boîte mail.</p>
        <p className="mt-1">Nous avons envoyé un lien de confirmation à {email}. Votre saisie en cours est conservée sur cet appareil.</p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <Field id="name" label="Prénom ou pseudo" autoComplete="given-name" value={name} onChange={setName} help="Affiché sur votre profil public, avec votre commune." />
      <Field id="email" label="Adresse e-mail" type="email" inputMode="email" autoComplete="email" value={email} onChange={setEmail} />
      <Field id="password" label="Mot de passe" type="password" autoComplete="new-password" minLength={8} value={password} onChange={setPassword} help="8 caractères minimum." />
      <CommuneInput value={place} onChange={setPlace} label="Votre commune (facultatif)" placeholder="Nom ou code postal" />
      <label className="flex cursor-pointer items-start gap-3">
        <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} className="mt-1 size-5 shrink-0 accent-[var(--color-sapin)]" />
        <span className="text-sm text-encre-2">
          J’accepte les{' '}
          <Link href="/conditions" className="link" target="_blank">
            conditions d’utilisation
          </Link>{' '}
          et la{' '}
          <Link href="/confidentialite" className="link" target="_blank">
            politique de confidentialité
          </Link>
          .
        </span>
      </label>
      {error ? (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
        {busy ? 'Création du compte…' : 'Créer mon compte'}
      </button>
    </form>
  );
}

export function ForgotPasswordForm() {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle');
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState('busy');
    setError(null);
    const { error: err } = await getBrowserSupabase().auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${SITE_URL}/auth/callback?suite=/nouveau-mot-de-passe`,
    });
    if (err && !/user not found/i.test(err.message)) {
      setError(frenchError(err));
      setState('idle');
      return;
    }
    setState('sent');
  }

  if (state === 'sent') {
    return (
      <div className="notice" role="status">
        <p className="font-semibold">C’est envoyé.</p>
        <p className="mt-1">Si un compte existe pour {email}, vous recevrez un lien pour choisir un nouveau mot de passe. Pensez à vérifier les courriers indésirables.</p>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="space-y-5">
      <Field id="email" label="Adresse e-mail" type="email" inputMode="email" autoComplete="email" value={email} onChange={setEmail} />
      {error ? (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary btn-block" disabled={state === 'busy' || !email}>
        {state === 'busy' ? 'Envoi…' : 'Recevoir un lien'}
      </button>
    </form>
  );
}

export function NewPasswordForm() {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 8) return setError('Choisissez un mot de passe d’au moins 8 caractères.');
    setBusy(true);
    setError(null);
    const { error: err } = await getBrowserSupabase().auth.updateUser({ password });
    if (err) {
      setError(frenchError(err));
      setBusy(false);
      return;
    }
    continueWithSession('/espace?mot-de-passe=modifie');
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <Field id="password" label="Nouveau mot de passe" type="password" autoComplete="new-password" minLength={8} value={password} onChange={setPassword} help="8 caractères minimum." />
      {error ? (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
        {busy ? 'Enregistrement…' : 'Enregistrer le mot de passe'}
      </button>
    </form>
  );
}
