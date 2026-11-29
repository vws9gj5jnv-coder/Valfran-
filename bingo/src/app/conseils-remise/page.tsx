import type { Metadata } from 'next';
import { ProsePage } from '@/components/ui/Prose';

export const metadata: Metadata = { title: 'Bien préparer une remise' };

export default function TipsPage() {
  return (
    <ProsePage kicker="Aide" title="Bien préparer une remise" intro="Quelques habitudes simples pour que l’échange se passe bien, des deux côtés.">
      <section>
        <h2>Avant le rendez-vous</h2>
        <ul>
          <li>Convenez d’un créneau dans la messagerie Bingo : il reste dans l’historique de l’échange.</li>
          <li>Préférez un lieu passant si vous ne vous connaissez pas : parking de commerce, place de la mairie.</li>
          <li>Ne partagez votre adresse qu’en message privé, une fois l’offre acceptée.</li>
          <li>Vendeur : rechargez la batterie et préparez les accessoires annoncés.</li>
        </ul>
      </section>
      <section>
        <h2>Pendant la remise</h2>
        <ul>
          <li>Acheteur : vérifiez la référence, l’état et le fonctionnement de l’objet avant de payer.</li>
          <li>Le règlement se fait entre vous, sur place. Bingo n’encaisse aucun paiement.</li>
          <li>Méfiez-vous de toute demande de paiement à distance, de coupon ou de lien externe : signalez-la.</li>
        </ul>
      </section>
      <section>
        <h2>Après</h2>
        <ul>
          <li>Confirmez la remise dans la conversation : la demande est marquée comme trouvée et l’objet comme remis.</li>
          <li>Laissez un avis honnête : il aide les autres membres.</li>
          <li>Un imprévu ? Annulez la remise : la demande et l’objet redeviennent disponibles.</li>
        </ul>
      </section>
    </ProsePage>
  );
}
