/**
 * Photographies éditoriales : de vrais objets ayant servi, dans de vrais ateliers et intérieurs.
 * Source : Open Images (photos Flickr sous licence Creative Commons Attribution 2.0).
 * Chaque photo est créditée sur la page /credits et au pied de l'image.
 */
import type { CategoryId } from '@/lib/categories';

export type EditorialPhoto = {
  src: string;
  width: number;
  height: number;
  alt: string;
  author: string;
  title: string;
  sourceUrl: string;
  /** Cadrage préféré quand l'image est recadrée. */
  position?: string;
};

const CC_BY = 'CC BY 2.0';
export const PHOTO_LICENSE = CC_BY;
export const PHOTO_LICENSE_URL = 'https://creativecommons.org/licenses/by/2.0/deed.fr';

export const PHOTOS = {
  boulonneuse: {
    src: '/photos/boulonneuse-roue.jpg', width: 1024, height: 681,
    alt: 'Boulonneuse sans fil posée au sol d’un garage, à côté d’une roue de voiture',
    author: 'Mark Hunter', title: 'Sealey Power Products - CP2400', sourceUrl: 'https://www.flickr.com/photos/toolstop/4294379901',
    position: '70% 55%',
  },
  visseuse: {
    src: '/photos/visseuse-copeaux.jpg', width: 1024, height: 685,
    alt: 'Visseuse à chocs debout au milieu de copeaux de bois sur le sol d’un atelier',
    author: 'Mark Hunter', title: 'Dewalt DCF885C2 Impact Driver', sourceUrl: 'https://www.flickr.com/photos/toolstop/5725834972',
    position: '55% 45%',
  },
  perceuse: {
    src: '/photos/perceuse-usee.jpg', width: 1024, height: 1024,
    alt: 'Perceuse-visseuse jaune très usée, posée sur un sol en béton',
    author: 'Gordon Watt', title: '12 years old. #dailydriver', sourceUrl: 'https://www.flickr.com/photos/gordon_watt/21250694268',
  },
  perceuseEtabli: {
    src: '/photos/perceuse-etabli.jpg', width: 833, height: 1024,
    alt: 'Perceuse sans fil bleue sur un établi en bois taché',
    author: 'Phil Gwinn', title: 'Bosch Drill', sourceUrl: 'https://www.flickr.com/photos/pegwinn/3557472376',
  },
  objectif: {
    src: '/photos/pentax-objectif.jpg', width: 1024, height: 819,
    alt: 'Appareil argentique Pentax et son objectif 50 mm, posés sur une table',
    author: 'Mike Fisher', title: 'My Old Flame', sourceUrl: 'https://www.flickr.com/photos/bfs_man/6913132187',
    position: '45% 55%',
  },
  hybride: {
    src: '/photos/sony-objectif.jpg', width: 682, height: 1024,
    alt: 'Boîtier hybride équipé d’un long objectif zoom, posé sur une table',
    author: 'Gene Wang', title: 'Sony FE 24-240 f3.5-6.3 OSS', sourceUrl: 'https://www.flickr.com/photos/gene_wang/16601827812',
  },
  guitares: {
    src: '/photos/guitares-mur.jpg', width: 768, height: 1024,
    alt: 'Deux guitares acoustiques accrochées au mur blanc d’une pièce',
    author: 'Larry Jacobsen', title: 'Kronbauer with Bashkin Blurred', sourceUrl: 'https://www.flickr.com/photos/ljguitar/377178587',
  },
  machineACoudre: {
    src: '/photos/machine-a-coudre.jpg', width: 1024, height: 768,
    alt: 'Machine à coudre posée sur une table de salle à manger en bois, à côté de bougies et de ciseaux',
    author: 'Elin B', title: 'My brand spanking new sewing machine!', sourceUrl: 'https://www.flickr.com/photos/beckmann/3425641977',
  },
  pantalon: {
    src: '/photos/pantalon-a-plat.jpg', width: 874, height: 1024,
    alt: 'Pantalon noir posé à plat sur un tissu bleu, prêt à être mesuré',
    author: 'David', title: '1296', sourceUrl: 'https://www.flickr.com/photos/bootbearwdc/37884139',
  },
  dressing: {
    src: '/photos/dressing.jpg', width: 1024, height: 683,
    alt: 'Dressing en bois avec des jeans pliés et des chemises suspendues',
    author: 'vicki moore', title: '303 Encina, Redwood City, CA', sourceUrl: 'https://www.flickr.com/photos/vickimoore/14994718240',
  },
} satisfies Record<string, EditorialPhoto>;

export type PhotoKey = keyof typeof PHOTOS;

const KEYWORDS: { re: RegExp; key: PhotoKey }[] = [
  { re: /boulonneuse|cle a chocs?|cle a choc/, key: 'boulonneuse' },
  { re: /visseuse a chocs?|visseuse|impact/, key: 'visseuse' },
  { re: /perceuse|perforateur|visseuse/, key: 'perceuse' },
  { re: /objectif|focale|zoom|argentique|pentax/, key: 'objectif' },
  { re: /hybride|reflex|boitier|appareil photo|camera/, key: 'hybride' },
  { re: /guitare|basse|ukulele|mandoline|banjo/, key: 'guitares' },
  { re: /machine a coudre|couture|surjeteuse/, key: 'machineACoudre' },
  { re: /pantalon|jean|chino|salopette/, key: 'pantalon' },
];

const BY_CATEGORY: Record<CategoryId, PhotoKey> = {
  outillage: 'boulonneuse',
  photo: 'objectif',
  musique: 'guitares',
  vetements: 'dressing',
  maison: 'machineACoudre',
  autre: 'perceuseEtabli',
};

function norm(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ');
}

/** Choisit la photographie qui correspond le mieux à l'objet recherché. */
export function photoFor(title: string | null | undefined, category: string | null | undefined): EditorialPhoto {
  const t = norm(title ?? '');
  const hit = KEYWORDS.find((k) => k.re.test(t));
  if (hit) return PHOTOS[hit.key];
  const key = category && category in BY_CATEGORY ? BY_CATEGORY[category as CategoryId] : 'boulonneuse';
  return PHOTOS[key];
}

/** Vrai si une photographie précise correspond au titre (et pas seulement à la catégorie). */
export function hasSpecificPhoto(title: string | null | undefined): boolean {
  const t = norm(title ?? '');
  return KEYWORDS.some((k) => k.re.test(t));
}

export function credit(p: EditorialPhoto): string {
  return `Photo : ${p.author}, ${CC_BY}`;
}
