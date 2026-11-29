import type { Metadata } from 'next';
import { ProsePage } from '@/components/ui/Prose';
import { PHOTO_LICENSE, PHOTO_LICENSE_URL, PHOTOS } from '@/lib/photos';

export const metadata: Metadata = { title: 'Crédits photo' };

export default function CreditsPage() {
  return (
    <ProsePage kicker="Informations" title="Crédits photo" intro="Les photographies éditoriales montrent de vrais objets ayant servi. Elles proviennent du jeu de données Open Images et sont publiées par leurs auteurs sous licence Creative Commons Attribution 2.0.">
      <ul className="!list-none !pl-0">
        {Object.values(PHOTOS).map((p) => (
          <li key={p.src} className="border-b border-trait py-3">
            <span className="font-medium">{p.alt}</span>
            <span className="block text-sm text-encre-2">
              « {p.title} » par {p.author} ·{' '}
              <a href={p.sourceUrl} className="link" rel="noreferrer">
                source
              </a>{' '}
              ·{' '}
              <a href={PHOTO_LICENSE_URL} className="link" rel="license noreferrer">
                {PHOTO_LICENSE}
              </a>{' '}
              · recadrée
            </span>
          </li>
        ))}
      </ul>
      <p className="text-sm text-encre-3">Polices : Bricolage Grotesque et Instrument Sans, sous licence SIL Open Font License 1.1.</p>
    </ProsePage>
  );
}
