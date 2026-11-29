import type { Metadata } from 'next';
import { ProsePage } from '@/components/ui/Prose';

export const metadata: Metadata = { title: 'Confidentialité' };

export default function PrivacyPage() {
  return (
    <ProsePage kicker="Informations" title="Vos données sur Bingo" intro="Ce que nous conservons, ce que voient les autres membres, et ce qui reste privé.">
      <section>
        <h2>Ce qui est public</h2>
        <ul>
          <li>Vos demandes : objet, budget, critères, commune (jamais votre adresse), photo de référence éventuelle.</li>
          <li>Votre profil limité : prénom ou pseudo, commune, ancienneté, nombre de remises et avis reçus.</li>
        </ul>
      </section>
      <section>
        <h2>Ce qui reste privé</h2>
        <ul>
          <li>Votre placard, ses photos et vos prix minimum : visibles par vous seul, y compris via l’API, avec des liens d’image temporaires.</li>
          <li>Vos offres et leurs photos : visibles par vous et par l’acheteur concerné.</li>
          <li>Vos conversations et rendez-vous : visibles par les deux participants uniquement.</li>
          <li>Votre adresse e-mail et votre position : la localisation n’est demandée que lorsque vous appuyez sur « Autour de moi », et seule la commune la plus proche est conservée.</li>
        </ul>
      </section>
      <section>
        <h2>Photos</h2>
        <p>Les photos sont réduites et leurs métadonnées (dont la position GPS) supprimées dans votre navigateur avant l’envoi. Si la reconnaissance visuelle est activée, la photo est transmise à notre prestataire d’intelligence artificielle pour lire la référence, sans être publiée.</p>
      </section>
      <section>
        <h2>Vos droits</h2>
        <p>Vous pouvez modifier votre profil à tout moment et demander l’accès, la rectification ou la suppression de vos données auprès de l’éditeur du site (voir les mentions légales).</p>
      </section>
    </ProsePage>
  );
}
