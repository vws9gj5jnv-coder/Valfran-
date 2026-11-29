# OVERDRIVE — Guide de direction artistique

## Intention
Science-fiction **industrielle crédible**, stylisée haut de gamme. Pas de photoréalisme coûteux, pas de style enfantin.
Matériaux métalliques usés, armures techniques, silhouettes athlétiques, éclairage cinématographique contrasté,
énergie précise et rare : l'orange doit *signifier* quelque chose.

## Palette (tokens CSS dans `src/ui/styles.css`, constantes 3D dans `src/render/materials.ts`)
| Rôle | Couleur | Usage |
|---|---|---|
| Noir carbone | `#101216` | fonds, fog, ciel |
| Anthracite | `#20252D` | panneaux UI, murs sombres |
| Gris métallique | `#46515D` | structures, éléments neutres |
| Blanc froid | `#EDF2F7` | texte, plaques d'armure claires, tracé RAIL |
| **Orange énergétique** | `#FF7900` | **signature** : OVERDRIVE, primes, butin, énergie, bouton JOUER, menace |
| Bleu électrique | `#35B8FF` | vous / informations neutres, extraction, portes ouvertes |
| Rouge danger | `#FF4048` | adversaires, menaces, dégâts reçus, contesté |

Jaune industriel `#E8B012` réservé aux bandes de danger. Les modes daltonisme remplacent la paire rouge/bleu
(amber/bleu pour protan/deutan, rouge/cyan pour tritan).

## Lisibilité — règles non négociables
1. **Jamais la couleur seule** : vous = anneau bleu + étiquette « VOUS » + barre plus large ; adversaires = anneau rouge + nom +
   étiquette BOT ; menace = chevrons ▲ comptables ; barres de vie crantées tous les 25 PV.
2. Personnages : plaques **claires** sur combinaison carbone → se détachent du sol gris foncé. Accents émissifs à la couleur de l'agent.
3. Projectiles : traînées additives colorées par arme (VORTEX orange, SHOCK bleu, RAIL blanc), têtes lumineuses, hauteur constante 1,25 m.
4. Dangers télégraphiés : grilles qui clignotent en jaune avant d'être actives (bleu-blanc + arcs), barils qui flashent avec un
   anneau rouge de rayon réel, laser RAIL visible par tous.
5. Les murs entre la caméra et le joueur sont tramés (découpe) : le joueur n'est jamais caché.

## Formes et UI
- Coins coupés à 45° (`clip-path`) sur tous les panneaux et boutons ; aucun coin arrondi hors commandes tactiles circulaires.
- Typographie : **Chakra Petch** (OFL, embarquée) 500/700 en capitales espacées pour titres, HUD et boutons ; police système pour
  les textes longs. Tailles en `rem` × échelle de texte réglable.
- Hiérarchie HUD : chiffres en gras, libellés minuscules espacés, fonds translucides 60 % pour rester lisibles sur tout décor.
- Animations UI courtes (≤ 350 ms), entrées « pop » pour les événements, respect de `prefers-reduced-motion`.

## Personnages — opérateurs réalistes (procéduraux)
Humains aux proportions réelles (~7,5 têtes, agrandis ×1,22 en jeu pour rester lisibles vue de dessus) en équipement
tactique de science-fiction crédible : combinaison en tissu technique (carte de normales tissée), membres musclés
(profils de révolution), gilet porte-plaques avec poches et radio, ceinturon, protections d'épaules, coudières, gantelets,
gants, plaques de cuisses, genouillères, protège-tibias, bottes à semelle, sac d'énergie dorsal, casque scellé à visière
réfléchissante légèrement émissive. Matériaux PBR : plaques à rayures et zones mates (cartes de normales et de rugosité
procédurales), nylon, métal du canon.

| Agent | Silhouette | Plaques | Équipement | Accent |
|---|---|---|---|---|
| BOLT | léger, élancé, antenne et crête sur le casque | céramique blanc froid | nylon noir | orange |
| TITAN | lourd (×1,2), casque d'assaut à plaque faciale, émetteur de bouclier à l'avant-bras | acier gris | vert olive | bleu |
| PULSE | médian, halo émetteur dorsal à 4 nœuds | composite sable | coyote | violet |

Animation : foulée calée sur la vitesse (flexion du genou au balancier, tangage du pied, balancement et roulis du bassin),
hanches vers le déplacement et buste vers la visée, arme tenue à deux mains par cinématique inverse (le recul déplace les
mains), recul du buste à l'impact selon la direction du tir, accroupissement pendant le dash, respiration au repos,
chute dans la direction du tir mortel puis disparition dans le sol.

## Effets
- Chaque action a un retour : flash de bouche orienté, étincelles d'impact colorées, éclat blanc sur le personnage touché,
  nombres de dégâts (critiques orange et plus gros), anneau d'onde pour éliminations / OVERDRIVE / esquive parfaite.
- OVERDRIVE = signature : onde orange, colonne de lumière, braises, accents qui brûlent, aberration chromatique et lueur de bord.
- Pas de ralenti en jeu (multijoueur). Réduction des flashs : intensités divisées, clignotements adoucis.

## Environnement — INDUSTRIAL ZERO
Béton à panneaux de 4 m, conteneurs ondulés (bleu-vert, rouille, acier), halls à bandes lumineuses bleues, machines avec
évents orange, réacteur central à anneaux pulsés, flaques de lumière chaude des lampes, noms de secteurs peints au sol.
Fog carbone pour la profondeur. À venir : éclairage précalculé, décals d'usure, câbles et passerelles en hauteur (non bloquants).

## Ressources
Aucune texture, modèle ou son externe : tout est généré par code au démarrage (voir `LICENSES.md`).
