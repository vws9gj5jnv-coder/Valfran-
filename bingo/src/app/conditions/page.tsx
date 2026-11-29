import type { Metadata } from 'next';
import { ProsePage } from '@/components/ui/Prose';

export const metadata: Metadata = { title: 'Conditions d’utilisation' };

export default function TermsPage() {
  return (
    <ProsePage kicker="Informations" title="Conditions d’utilisation" intro="Version de lancement. Ce texte doit être relu et complété avant la mise en ligne publique.">
      <section>
        <h2>Le service</h2>
        <p>Bingo met en relation des particuliers : des acheteurs publient les objets qu’ils recherchent, d’autres particuliers leur proposent les leurs. Bingo n’est partie à aucune vente et n’encaisse aucun paiement : le règlement se fait entre les participants, lors de la remise en main propre.</p>
      </section>
      <section>
        <h2>Vos engagements</h2>
        <ul>
          <li>Décrire honnêtement l’objet proposé, son état réel et ses éventuels défauts.</li>
          <li>Ne proposer que des objets dont vous êtes propriétaire et dont la vente est autorisée.</li>
          <li>Rester courtois et respecter les rendez-vous convenus, ou les annuler à temps.</li>
          <li>Ne pas utiliser Bingo à des fins commerciales sans l’indiquer clairement.</li>
        </ul>
      </section>
      <section>
        <h2>Objets interdits</h2>
        <p>Armes, produits dangereux ou périmés, contrefaçons, médicaments, animaux et tout objet dont la vente entre particuliers est interdite. Les contenus signalés sont examinés par la modération, qui peut les retirer et suspendre un compte.</p>
      </section>
    </ProsePage>
  );
}
