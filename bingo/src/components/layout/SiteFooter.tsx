import Link from 'next/link';
import { Wordmark } from '@/components/brand/Wordmark';

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-trait">
      <div className="container-page grid gap-8 py-10 md:grid-cols-[1.2fr_2fr] md:py-14">
        <div className="max-w-xs">
          <Wordmark className="h-7 w-auto text-encre" />
          <p className="mt-3 text-sm text-encre-2">
            La seconde main à l’envers : les acheteurs disent ce qu’ils cherchent, vous proposez ce que vous avez.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-6 text-sm sm:grid-cols-3">
          <div>
            <p className="kicker text-encre-3">Bingo</p>
            <ul className="mt-3 space-y-2">
              <li><Link className="link" href="/explorer">Explorer les demandes</Link></li>
              <li><Link className="link" href="/chercher">Publier une recherche</Link></li>
              <li><Link className="link" href="/proposer">J’ai un objet</Link></li>
            </ul>
          </div>
          <div>
            <p className="kicker text-encre-3">Aide</p>
            <ul className="mt-3 space-y-2">
              <li><Link className="link" href="/comment-ca-marche">Comment ça marche</Link></li>
              <li><Link className="link" href="/conseils-remise">Bien préparer une remise</Link></li>
            </ul>
          </div>
          <div>
            <p className="kicker text-encre-3">Informations</p>
            <ul className="mt-3 space-y-2">
              <li><Link className="link" href="/conditions">Conditions d’utilisation</Link></li>
              <li><Link className="link" href="/confidentialite">Confidentialité</Link></li>
              <li><Link className="link" href="/mentions-legales">Mentions légales</Link></li>
              <li><Link className="link" href="/credits">Crédits photo</Link></li>
            </ul>
          </div>
        </div>
      </div>
    </footer>
  );
}
