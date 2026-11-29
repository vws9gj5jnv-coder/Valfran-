import type { Metadata } from 'next';
import Link from 'next/link';
import { ProsePage } from '@/components/ui/Prose';

export const metadata: Metadata = { title: 'Comment ça marche' };

export default function HowPage() {
  return (
    <ProsePage kicker="Bingo" title="La seconde main à l’envers" intro="Sur Bingo, ce sont les acheteurs qui publient ce qu’ils recherchent. Les particuliers découvrent qui veut acheter les objets qu’ils possèdent.">
      <section>
        <h2>Vous cherchez un objet</h2>
        <p>Indiquez l’objet, votre budget maximum et votre commune : c’est suffisant. Vous pouvez préciser une référence, l’état accepté, vos mesures, vos disponibilités et une date de fin, en distinguant ce que vous exigez de ce que vous préférez.</p>
        <p>Les personnes qui ont cet objet vous font une offre avec son état réel, leur prix et des photos. Vous comparez, vous acceptez celle qui vous convient : l’objet et votre demande sont alors réservés.</p>
        <p>
          <Link href="/chercher" className="link font-semibold">
            Publier ce que je cherche
          </Link>
        </p>
      </section>
      <section>
        <h2>Vous avez un objet</h2>
        <p>Photographiez-le ou saisissez son nom ou sa référence. Bingo affiche les demandes compatibles près de chez vous et explique chaque résultat en quelques mots, par exemple « Référence exacte · À 18 km · Batterie facultative ». Une différence sur un critère exigé écarte la demande ; une information manquante est signalée « à vérifier ».</p>
        <p>Une référence saisie avec une espace ou un tiret (« DTW 285 », « DTW-285 ») retrouve la même demande. Deux modèles différents restent distincts.</p>
        <p>
          <Link href="/proposer" className="link font-semibold">
            Voir qui cherche ce que j’ai
          </Link>
        </p>
      </section>
      <section>
        <h2>Votre placard privé</h2>
        <p>Rangez-y un objet que vous céderiez un jour, avec un prix minimum que vous seul connaissez. Quand une nouvelle demande correspond, vous êtes prévenu, et vous décidez de répondre ou non. Personne d’autre ne voit votre placard, vos photos ni votre prix minimum.</p>
      </section>
      <section>
        <h2>La remise</h2>
        <p>Vous échangez dans une messagerie privée, une conversation par offre. Vous y convenez d’un créneau et, si besoin, partagez une adresse précise, visible uniquement par l’autre participant. Le règlement se fait entre vous, lors de la remise en main propre. Chacun confirme ensuite la remise, puis peut laisser un avis.</p>
        <p>
          <Link href="/conseils-remise" className="link">
            Nos conseils pour une remise sereine
          </Link>
        </p>
      </section>
    </ProsePage>
  );
}
