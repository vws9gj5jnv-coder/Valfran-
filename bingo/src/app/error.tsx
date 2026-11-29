'use client';

import Link from 'next/link';

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="container-page max-w-2xl pb-16 pt-14">
      <p className="kicker text-encre-3">Erreur</p>
      <h1 className="mt-2 font-display text-[2.25rem] font-extrabold leading-none tracking-[-0.03em]">Quelque chose s’est mal passé.</h1>
      <p className="mt-4 text-encre-2">Vos saisies en cours sont conservées sur cet appareil. Réessayez dans un instant.</p>
      <div className="mt-8 flex flex-wrap gap-3">
        <button type="button" className="btn btn-primary" onClick={reset}>
          Réessayer
        </button>
        <Link href="/" className="btn btn-secondary">
          Accueil
        </Link>
      </div>
    </div>
  );
}
