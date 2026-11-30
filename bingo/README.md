# Bingo

Site français de seconde main **à l’envers** : les acheteurs publient ce qu’ils recherchent, les particuliers
découvrent qui veut acheter les objets qu’ils possèdent.

Le moment central : dans son garage, on photographie (ou on saisit) la référence d’un outil, et Bingo montre qu’une
personne à proximité cherche précisément ce modèle — « Référence exacte · À 18 km · Batterie facultative ». On lui
propose alors le sien, avec son état réel, son prix et un créneau de retrait.

**Stack** : Next.js 16 (App Router, TypeScript), Tailwind CSS 4, Supabase (PostgreSQL, authentification, stockage),
polices Bricolage Grotesque et Instrument Sans auto-hébergées.

---

## Démarrage local

Prérequis : Node.js 22 et Docker (pour Supabase en local).

```bash
cd bingo
npm install
npm run db:start    # Supabase local : base, authentification, stockage, e-mails de test
npm run env:local   # écrit .env.local avec l'URL et les clés du Supabase local
npm run demo:seed   # données de démonstration (local uniquement)
npm run dev         # http://localhost:3000
```

`.env.example` décrit chaque variable si vous préférez remplir `.env.local` à la main.

Les migrations (`supabase/migrations`) sont appliquées au démarrage. Pour repartir d’une base vierge :
`npm run db:reset` puis `npm run demo:seed`. Les e-mails envoyés en local (inscription, mot de passe oublié) sont
visibles sur http://127.0.0.1:54324.

### Comptes de démonstration

Mot de passe commun : `Bingo-demo-2026`

| Rôle | E-mail | Profil |
|---|---|---|
| Acheteuse | `acheteur@demo.bingo.test` | Camille, Remiremont — cherche une boulonneuse Makita DTW285 |
| Vendeur | `vendeur@demo.bingo.test` | Julien, Épinal — placard avec un objectif Pentax (alerte de correspondance) |
| Tiers | `curieux@demo.bingo.test` | Sophie — sert à vérifier que placard et conversations restent privés |
| Modération | `moderation@demo.bingo.test` | accès à `/admin` |

Les données de démonstration comprennent notamment une **boulonneuse recherchée près de Remiremont**, un **objectif
photo près d’Épinal** et un **pantalon décrit par ses mesures réelles**. Elles sont créées uniquement par
`npm run demo:seed`, qui refuse de s’exécuter sur une URL Supabase distante (sauf `BINGO_DEMO_SEED=autoriser` pour
un projet de démonstration dédié). Aucune donnée fictive n’est présente dans les migrations : la production démarre
vide. Activez `NEXT_PUBLIC_DEMO_MODE=true` sur un environnement de démonstration pour afficher un bandeau.

### Essayer Bingo en cinq minutes

1. **Sans compte** : l’accueil, puis « Recherchés autour de vous » et l’Explorer (cherchez `DTW285`).
2. **Vendeur** — connectez-vous avec `vendeur@demo.bingo.test`, touchez « J’ai un objet », puis « Saisir un nom ou une
   référence » et tapez `Makita DTW 285`. La demande de Camille apparaît : « Référence exacte · À 20 km · Batterie
   facultative ». « Proposer le mien » : état, prix, photo, créneau, puis « Envoyer mon offre ».
3. **Acheteuse** — dans une fenêtre de navigation privée, connectez-vous avec `acheteur@demo.bingo.test` : « Mon
   espace » montre l’offre à comparer. Acceptez-la, puis échangez dans la messagerie (créneau, adresse partagée en privé).
4. **Remise** — chacun touche « Confirmer la remise », puis l’acheteuse laisse un avis.
5. **Confidentialité** — avec `curieux@demo.bingo.test`, ouvrez l’adresse de la conversation ou d’un objet du placard
   de Julien : « Cette page n’existe pas, ou plus. »

Le placard de Julien contient aussi un objectif Pentax qui correspond à une demande proche d’Épinal (« Mon placard »).

### Sur un téléphone, avec le même Wi-Fi

```bash
npm run env:local -- --reseau   # utilise l'adresse de l'ordinateur sur le Wi-Fi (ex. 192.168.1.20)
npm run build
npm run start
```

Ouvrez ensuite sur le téléphone l’adresse affichée, par exemple `http://192.168.1.20:3000`. Si l’ordinateur demande
d’autoriser les connexions entrantes, acceptez. « Prendre une photo » ouvre l’appareil photo ; sans HTTPS, le
téléphone refuse « Autour de moi » : saisissez la commune. Pour revenir à l’ordinateur seul : `npm run env:local`,
puis relancez. Pour tout essayer en HTTPS (localisation comprise), déployez une démonstration (voir Déploiement).

---

## Variables d’environnement

| Variable | Où | Rôle |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | navigateur + serveur | URL publique (liens de confirmation et de réinitialisation) |
| `NEXT_PUBLIC_SUPABASE_URL` | navigateur + serveur | URL de l’API Supabase |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | navigateur + serveur | clé publiable (anonyme) ; la sécurité repose sur les règles d’accès en base |
| `SUPABASE_SECRET_KEY` | scripts uniquement | données de démonstration et tests ; **l’application n’en a pas besoin** |
| `ANTHROPIC_API_KEY` | serveur, facultatif | active la lecture de la référence sur la photo |
| `BINGO_VISION_MODEL` | serveur, facultatif | modèle de reconnaissance (par défaut `claude-opus-5-5`) |
| `NEXT_PUBLIC_DEMO_MODE` | navigateur + serveur | `true` affiche le bandeau « environnement de démonstration » |

Sans `ANTHROPIC_API_KEY`, la photo est conservée et Bingo demande simplement le nom ou la référence.

---

## Scripts

| Commande | Effet |
|---|---|
| `npm run dev` / `build` / `start` | développement, build de production, serveur de production |
| `npm run typecheck` | contrôle des types |
| `npm run lint` | ESLint (règles Next.js et React Compiler) |
| `npm run test:unit` | normalisation des références, explications, formats français |
| `npm run test:db` | règles d’accès, stockage privé, réservations simultanées (Supabase local requis) |
| `npm run test:e2e` | parcours Playwright : vente de démonstration complète, cas concrets, accessibilité à 360 et 1440 px |
| `npm run env:local` | écrit `.env.local` depuis le Supabase local (`-- --reseau` : pour un téléphone sur le Wi-Fi) |
| `npm run demo:seed` | (re)crée les données de démonstration |
| `npm run communes:sql` | régénère la migration des communes depuis `supabase/data/communes.csv.gz` |

---

## Architecture

```
bingo/
  src/app/            pages (App Router) et actions serveur (actions.ts)
    page.tsx          accueil : annonce dans la photo, « Recherchés autour de vous »
    explorer/         recherche, filtres et tri décrits dans l'URL
    demandes/[id]/    fiche de demande, et /offre : composition d'une offre
    chercher/         « Je cherche un objet » (assistant en 3 étapes, brouillon conservé)
    proposer/         « J'ai un objet » (photo ou saisie → demandes compatibles)
    espace/           tableau de bord, demandes, placard, offres, rendez-vous, notifications, profil
    messages/         conversations privées (une par offre)
    admin/            modération des signalements
    api/reconnaissance  lecture facultative de la référence sur une photo
  src/components/     interface (mot-symbole, annonces, formulaires, messagerie…)
  src/lib/            formats, catégories et critères, normalisation, accès aux données
  supabase/migrations schéma, règles d'accès, correspondances, transactions, stockage
  scripts/            données de démonstration, génération des communes, mot-symbole
  tests/              unitaires, base de données, Playwright
```

### Sécurité et confidentialité

- **Row Level Security sur toutes les tables**, privilèges explicites colonne par colonne pour les écritures, et un
  schéma `private` (non exposé par l’API) pour les fonctions internes.
- **Placard privé** : objets, photos et prix minimum lisibles par leur seul propriétaire, y compris par l’API.
  Les photos sont dans un compartiment privé (`item-photos`), servies par liens signés temporaires ; une URL publique
  ne fonctionne pas. Les alertes de correspondance sont calculées en base : l’acheteur n’apprend jamais l’existence
  d’un objet rangé.
- **Offres, conversations, rendez-vous** : visibles par les deux participants uniquement. Les photos d’offre
  (`offer-photos`) ne sont lisibles que par le vendeur et l’acheteur concerné. L’adresse précise ne se partage que
  dans la messagerie.
- **Écritures sensibles par fonctions serveur** (`create_offer`, `accept_offer`, `cancel_deal`, `confirm_handover`…) :
  contrôles d’identité, verrous de ligne dans un ordre constant (demande → objet → offre) et index uniques partiels
  qui rendent une double réservation impossible, même en cas de clics simultanés (voir `tests/db/concurrency.test.ts`).
- Les envois d’offre et de demande sont **idempotents** (jeton client) : une connexion interrompue n’entraîne pas de
  doublon. Les brouillons (photos comprises) sont conservés sur l’appareil (IndexedDB).
- Les photos sont réduites dans le navigateur et **leurs métadonnées GPS supprimées** avant l’envoi.
- La géolocalisation n’est demandée qu’au clic sur « Autour de moi » ; seule la commune la plus proche est conservée.

### Correspondances

- Les références sont normalisées (`DTW 285`, `dtw-285` → `dtw285`) sans jamais couper un mot : `DTW2850` reste
  distinct de `DTW285`. Une variante de kit (`DTW285Z`) est signalée « à vérifier ». Les unités (`18V`, `5Ah`) ne
  sont pas prises pour des références.
- Chaque demande distingue **exigences** et **préférences**, avec des critères adaptés à la catégorie (batterie et
  tension pour un outil, mesures réelles avec tolérance pour un vêtement, monture et focale pour un objectif…).
  Un critère exigé contredit écarte la demande ; une information manquante est affichée « à vérifier ».
- Les correspondances du placard sont **recalculées par déclencheur** à chaque création ou modification d’une
  demande ou d’un objet. Une alerte n’est envoyée que s’il n’y a aucune contradiction et si le budget atteint le prix
  minimum confidentiel.
- Notifications regroupées (une ligne non lue par sujet, avec un compteur) et réglables par type.

### Données de référence et visuels

- **Communes** : 34 740 communes (codes postaux, population) du découpage administratif Etalab ; centres calculés à
  partir des contours IGN Admin Express (Licence Ouverte). Distances calculées entre centres de communes.
- **Photographies** : vraies photos d’objets ayant servi, issues du jeu Open Images (Flickr, licence CC BY 2.0),
  créditées au pied de chaque image et sur `/credits`.
- **Polices** : Bricolage Grotesque et Instrument Sans (SIL OFL 1.1), servies depuis le site.

---

## Déploiement

1. **Supabase** : créez un projet (région UE), puis depuis `bingo/` : `npx supabase link --project-ref <ref>` et
   `npx supabase db push`. Dans *Authentication → URL configuration*, déclarez l’URL du site et
   `https://votre-domaine/auth/callback`. Activez la confirmation des e-mails et configurez un SMTP.
2. **Vercel** (ou tout hébergeur Next.js) : importez le dépôt avec **Root Directory = `bingo`**, renseignez les
   variables `NEXT_PUBLIC_*` (et `ANTHROPIC_API_KEY` si souhaité). La clé secrète Supabase n’est pas nécessaire.
3. Ne lancez jamais `npm run demo:seed` sur la production.

## Limites connues de cette première version

- Les notifications sont internes au site (cloche, compteurs, tableau de bord) ; l’envoi par e-mail reste à brancher.
- La limite de fréquence de la reconnaissance visuelle est conservée en mémoire (une instance) ; utilisez un stockage
  partagé si vous déployez plusieurs instances.
- Le règlement se fait entre les participants lors de la remise ; aucun paiement en ligne.
- Les textes légaux (`/conditions`, `/confidentialite`, `/mentions-legales`) sont des trames à compléter par l’éditeur.
