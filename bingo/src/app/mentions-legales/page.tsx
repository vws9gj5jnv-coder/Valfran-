import type { Metadata } from 'next';
import { ProsePage } from '@/components/ui/Prose';

export const metadata: Metadata = { title: 'Mentions légales' };

export default function LegalPage() {
  return (
    <ProsePage kicker="Informations" title="Mentions légales" intro="À compléter par l’éditeur avant la mise en ligne publique.">
      <section>
        <h2>Éditeur</h2>
        <p>Raison sociale, adresse, numéro SIREN et directeur de la publication : à renseigner.</p>
      </section>
      <section>
        <h2>Hébergement</h2>
        <p>Application et base de données : à renseigner selon l’hébergeur retenu (par exemple Vercel et Supabase, région Union européenne).</p>
      </section>
      <section>
        <h2>Données de référence</h2>
        <p>Liste des communes : découpage administratif Etalab et contours IGN Admin Express, sous Licence Ouverte.</p>
      </section>
    </ProsePage>
  );
}
