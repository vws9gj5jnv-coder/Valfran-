/** Catégories, critères propres à chaque catégorie, états et disponibilités. */

export type CategoryId = 'outillage' | 'musique' | 'vetements' | 'photo' | 'maison' | 'autre';

export type Category = {
  id: CategoryId;
  label: string;
  /** Exemples affichés dans les champs de saisie. */
  example: string;
  keywords: string[];
};

export const CATEGORIES: Category[] = [
  {
    id: 'outillage',
    label: 'Outillage',
    example: 'Boulonneuse Makita DTW285',
    keywords: [
      'boulonneuse', 'cle a choc', 'perceuse', 'visseuse', 'perforateur', 'meuleuse', 'disqueuse', 'scie', 'ponceuse',
      'rabot', 'defonceuse', 'compresseur', 'tronconneuse', 'taille haie', 'taille-haie', 'debroussailleuse', 'nettoyeur',
      'etabli', 'servante', 'outil', 'marteau', 'niveau laser', 'decapeur', 'agrafeuse', 'cloueur', 'souffleur', 'tondeuse',
      'serre joint', 'etau', 'cric', 'chandelle', 'poste a souder', 'multimetre', 'scie sauteuse', 'scie circulaire',
    ],
  },
  {
    id: 'musique',
    label: 'Musique',
    example: 'Guitare folk Yamaha FG800',
    keywords: [
      'guitare', 'basse', 'ampli', 'amplificateur', 'piano', 'clavier', 'synthe', 'synthetiseur', 'violon', 'violoncelle',
      'ukulele', 'micro', 'pedale', 'saxophone', 'trompette', 'flute', 'accordeon', 'clarinette', 'cajon', 'tambour',
      'batterie electronique', 'cymbale', 'metronome', 'pupitre', 'harmonica', 'mandoline', 'banjo', 'table de mixage',
    ],
  },
  {
    id: 'vetements',
    label: 'Vêtements',
    example: 'Pantalon de travail Dickies',
    keywords: [
      'pantalon', 'jean', 'veste', 'manteau', 'chemise', 'robe', 'pull', 'chaussures', 'bottes', 'blouson', 'parka', 'short',
      'jupe', 'combinaison', 'salopette', 'doudoune', 'gilet', 'sweat', 'tee shirt', 't-shirt', 'baskets', 'costume', 'ciré',
      'imperméable', 'impermeable', 'polaire', 'bermuda', 'chino',
    ],
  },
  {
    id: 'photo',
    label: 'Photo',
    example: 'Objectif Canon EF 50 mm f/1.8',
    keywords: [
      'objectif', 'appareil photo', 'reflex', 'hybride', 'boitier', 'flash', 'trepied', 'zoom', 'focale', 'argentique',
      'polaroid', 'camera', 'camescope', 'telemetre', 'pare soleil', 'bague', 'teleconvertisseur', 'filtre',
    ],
  },
  {
    id: 'maison',
    label: 'Maison',
    example: 'Machine à coudre Singer',
    keywords: [
      'robot', 'mixeur', 'blender', 'batteur', 'machine a coudre', 'aspirateur', 'lampe', 'chaise', 'fauteuil', 'table',
      'canape', 'meuble', 'cafetiere', 'machine a cafe', 'four', 'micro ondes', 'refrigerateur', 'frigo', 'lave linge',
      'seche linge', 'poele', 'casserole', 'cocotte', 'vaisselle', 'luminaire', 'miroir', 'tapis', 'commode', 'buffet',
      'etagere', 'bibliotheque', 'plancha', 'barbecue', 'bouilloire', 'grille pain', 'yaourtiere', 'radiateur',
    ],
  },
  {
    id: 'autre',
    label: 'Autre',
    example: 'Porte-vélo pour attelage',
    keywords: [],
  },
];

export const CATEGORY_BY_ID: Record<CategoryId, Category> = Object.fromEntries(CATEGORIES.map((c) => [c.id, c])) as Record<
  CategoryId,
  Category
>;

export function isCategory(value: unknown): value is CategoryId {
  return typeof value === 'string' && value in CATEGORY_BY_ID;
}

export function categoryLabel(id: string | null | undefined): string {
  return id && isCategory(id) ? CATEGORY_BY_ID[id].label : 'Autre';
}

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Devine la catégorie à partir d'un nom d'objet (« boulonneuse » → outillage). */
export function detectCategory(title: string): CategoryId | null {
  const text = ` ${normalize(title)} `;
  let best: { id: CategoryId; len: number } | null = null;
  for (const c of CATEGORIES) {
    for (const k of c.keywords) {
      const key = ` ${normalize(k)}`;
      if (text.includes(`${key} `) || text.includes(`${key}s `) || text.includes(`${key}x `)) {
        if (!best || key.length > best.len) best = { id: c.id, len: key.length };
      }
    }
  }
  return best?.id ?? null;
}

// ─────────────────────────────────────────────────────────────
//  Critères propres à chaque catégorie
// ─────────────────────────────────────────────────────────────

export type CriterionKind = 'tri' | 'number' | 'text' | 'select' | 'boolean';

export type CriterionDef = {
  key: string;
  label: string;
  kind: CriterionKind;
  unit?: string;
  options?: { value: string; label: string }[];
  placeholder?: string;
  help?: string;
  /** Tolérance par défaut pour les mesures. */
  tolerance?: number;
  /** Question posée au vendeur quand l'information manque. */
  question: string;
  /** Accord au féminin (« Batterie facultative »). */
  feminine?: boolean;
};

const TRI_OPTIONS = [
  { value: 'avec', label: 'Avec' },
  { value: 'sans', label: 'Sans' },
  { value: 'indifferent', label: 'Peu importe' },
];

export const MOUNTS = [
  'Canon EF', 'Canon EF-S', 'Canon RF', 'Nikon F', 'Nikon Z', 'Sony E', 'Sony A', 'Fujifilm X', 'Micro 4/3',
  'L-Mount', 'Pentax K', 'Leica M', 'M42', 'Autre monture',
];

export const CRITERIA: Record<CategoryId, CriterionDef[]> = {
  outillage: [
    { key: 'battery', label: 'Batterie', kind: 'tri', options: TRI_OPTIONS, feminine: true, question: 'Votre outil est-il fourni avec une batterie ?' },
    { key: 'charger', label: 'Chargeur', kind: 'tri', options: TRI_OPTIONS, question: 'Le chargeur est-il fourni ?' },
    { key: 'voltage', label: 'Tension', kind: 'number', unit: 'V', placeholder: '18', question: 'Quelle est la tension de votre outil ?' },
  ],
  vetements: [
    { key: 'size_label', label: 'Taille indiquée', kind: 'text', placeholder: '40, M, W32 L34', question: 'Quelle taille est indiquée sur l’étiquette ?' },
    {
      key: 'waist_cm', label: 'Tour de taille', kind: 'number', unit: 'cm', tolerance: 1, placeholder: '84',
      help: 'Mesuré à plat, multiplié par deux.', question: 'Quel est le tour de taille mesuré ?',
    },
    { key: 'inseam_cm', label: 'Entrejambe', kind: 'number', unit: 'cm', tolerance: 1, placeholder: '80', question: 'Quelle est la longueur d’entrejambe ?' },
    { key: 'length_cm', label: 'Longueur totale', kind: 'number', unit: 'cm', tolerance: 1, placeholder: '104', question: 'Quelle est la longueur totale ?' },
    { key: 'chest_cm', label: 'Tour de poitrine', kind: 'number', unit: 'cm', tolerance: 2, placeholder: '100', question: 'Quel est le tour de poitrine mesuré ?' },
  ],
  photo: [
    {
      key: 'mount', label: 'Monture', kind: 'select', options: MOUNTS.map((m) => ({ value: m, label: m })),
      question: 'Quelle est la monture de votre objectif ou boîtier ?',
    },
    { key: 'focal', label: 'Focale', kind: 'text', unit: 'mm', placeholder: '50 ou 18-55', question: 'Quelle est la focale ?' },
    { key: 'aperture', label: 'Ouverture', kind: 'text', placeholder: 'f/1.8', question: 'Quelle est l’ouverture maximale ?' },
  ],
  musique: [
    { key: 'left_handed', label: 'Pour gaucher', kind: 'boolean', question: 'L’instrument est-il pour gaucher ?' },
    { key: 'size', label: 'Taille', kind: 'text', placeholder: '4/4, 3/4…', question: 'Quelle est la taille de l’instrument ?' },
  ],
  maison: [
    { key: 'width_cm', label: 'Largeur', kind: 'number', unit: 'cm', tolerance: 2, question: 'Quelle est la largeur ?' },
    { key: 'depth_cm', label: 'Profondeur', kind: 'number', unit: 'cm', tolerance: 2, question: 'Quelle est la profondeur ?' },
    { key: 'height_cm', label: 'Hauteur', kind: 'number', unit: 'cm', tolerance: 2, question: 'Quelle est la hauteur ?' },
    { key: 'color', label: 'Couleur', kind: 'text', placeholder: 'Bois clair', question: 'De quelle couleur est l’objet ?' },
  ],
  autre: [],
};

export function criterionDef(category: string | null | undefined, key: string): CriterionDef | undefined {
  if (!category || !isCategory(category)) {
    return Object.values(CRITERIA).flat().find((c) => c.key === key);
  }
  return CRITERIA[category].find((c) => c.key === key) ?? Object.values(CRITERIA).flat().find((c) => c.key === key);
}

/** Critère tel qu'enregistré sur une demande. */
export type RequestCriterion = {
  key: string;
  value: string | number | boolean;
  required: boolean;
  tolerance?: number;
};

/** Valeur lisible d'un critère : « Avec batterie », « 84 cm (± 1 cm) », « Canon EF ». */
export function criterionValueLabel(category: string | null | undefined, c: { key: string; value: unknown; tolerance?: number }): string {
  const def = criterionDef(category, c.key);
  if (!def) return String(c.value);
  if (def.kind === 'tri') {
    if (c.value === 'avec') return `Avec ${def.label.toLowerCase()}`;
    if (c.value === 'sans') return `Sans ${def.label.toLowerCase()}`;
    return `${def.label} ${def.feminine ? 'facultative' : 'facultatif'}`;
  }
  if (def.kind === 'boolean') return c.value === true || c.value === 'true' ? def.label : `${def.label} : non`;
  if (def.kind === 'number') {
    const tol = c.tolerance ?? def.tolerance;
    return `${def.label} ${String(c.value).replace('.', ',')} ${def.unit ?? ''}${tol ? ` (± ${tol} ${def.unit ?? ''})` : ''}`.replace(/\s+/g, ' ').trim();
  }
  if (def.key === 'focal') return `Focale ${c.value} mm`;
  if (def.key === 'size_label') return `Taille ${c.value}`;
  return `${def.label} : ${c.value}`;
}

// ─────────────────────────────────────────────────────────────
//  États, disponibilités, rayons
// ─────────────────────────────────────────────────────────────

export type ConditionId = 'neuf' | 'tres_bon' | 'bon' | 'correct' | 'pieces';

export const CONDITIONS: { id: ConditionId; label: string; hint: string }[] = [
  { id: 'neuf', label: 'Neuf, jamais servi', hint: 'Encore dans son emballage ou jamais utilisé.' },
  { id: 'tres_bon', label: 'Très bon état', hint: 'Peu servi, aucune trace notable.' },
  { id: 'bon', label: 'Bon état', hint: 'Traces d’usage, fonctionne parfaitement.' },
  { id: 'correct', label: 'État correct', hint: 'Usure visible, fonctionne.' },
  { id: 'pieces', label: 'Pour pièces', hint: 'Ne fonctionne pas ou incomplet.' },
];

export const DEFAULT_CONDITIONS: ConditionId[] = ['neuf', 'tres_bon', 'bon', 'correct'];

export function conditionLabel(id: string | null | undefined): string {
  return CONDITIONS.find((c) => c.id === id)?.label ?? '';
}

export const AVAILABILITY = [
  { id: 'semaine_journee', label: 'En semaine, en journée' },
  { id: 'semaine_soir', label: 'En semaine, le soir' },
  { id: 'samedi', label: 'Le samedi' },
  { id: 'dimanche', label: 'Le dimanche' },
] as const;

export function availabilityLabel(id: string): string {
  return AVAILABILITY.find((a) => a.id === id)?.label ?? id;
}

export const RADIUS_OPTIONS = [5, 10, 20, 30, 50, 100];
