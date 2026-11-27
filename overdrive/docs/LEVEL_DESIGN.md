# INDUSTRIAL ZERO — Level design

64 × 44 m, symétrie centrale (rotation 180°) : chaque spawn, zone d'extraction, module d'arme et danger a un homologue
exact → équité en chacun pour soi. Traversée complète ≈ 11 s à 6 m/s : peu de temps mort, combats permanents.
Définition : `src/config/maps/industrialZero.ts`. Validité vérifiée par `tests/ai.test.ts`.

```
 N ┌──────────────────────────────────────────────────────────────┐
   │ [EX]  LOADING BAY          GANTRY  [EX]     ▒▒ couloir nord ▒▒│
   │  ▮▮ conteneurs  ▪▪caisses   ═══════     ┌──── MACHINE HALL ──┐│
   │      ▮▮      ●baril     ▐ cover ▐      │  ■ machine   RAIL  ││ [EX]
   │ ▮       ▮▮  SHOCK         ⚡grille⚡     door      ■        door
   │      ●        ▪▪     ▐cover▐ ▪ ◎ ▪ ▐cover▐                    │
   │  ■ machine     ○pilier        REACTOR         ...miroir...    │
   └──────────────────────────────────────────────────────────────┘ S
```

## Zones et intentions
| Zone | Intention | Éléments |
|---|---|---|
| **Réacteur (centre)** | Point chaud permanent, apparition du noyau énergétique | Colonne centrale (couverture à 360°), 4 couvertures basses, anneau de caisses destructibles, plateforme lisible |
| **Gantry (N/S)** | Ligne de tir longue pour le RAIL, extraction exposée | Mur bas de 9 m, deux couvertures latérales, zone d'extraction en bord de carte |
| **Grilles électrifiées** | Couloirs à risque entre centre et gantry, contrôle du tempo | Cycle annoncé (jaune 1,5 s → actif 3 s), cycle rapide pendant *Overload* |
| **Loading Bay (NO/SE)** | Flanc et embuscades, combats rapprochés (SHOCK) | Couloirs de conteneurs, caisses, barils explosifs, module SHOCK, zone d'extraction de coin |
| **Machine Hall (NE/SO)** | Pièce fermée à risque/récompense : module **RAIL** au centre | Portes automatiques sud/est (bloquent les tirs fermées), ouverture ouest, machines-couvertures, baril central |
| **Couloir de service nord** | Raccourci temporaire | Volet fermé, ouvert 25 s pendant l'événement *Breach* |
| **Allées est/ouest** | Rotation entre quadrants sans traverser le centre | Machines, cuves, piliers |

## Règles appliquées
- **Aucune longue traversée vide** : couvertures, conteneurs ou piliers dans chaque secteur (à quantifier avec un outil de mesure des lignes de vue — non fait).
- **Spawns** : 16 points en bordure ; au départ, sélection par point le plus éloigné (distance minimale entre deux joueurs : **13,0 m**,
  mesurée sur 200 graines) ; en réapparition, score = distance aux ennemis − pénalité si un ennemi a la ligne de vue.
- **Extraction** : 6 zones (3 paires symétriques) en périphérie → s'extraire impose de quitter le centre (prise de risque).
  Les zones ouvertes sont choisies les plus éloignées l'une de l'autre.
- **Ressources** : 14 cellules d'énergie réparties symétriquement, 6 modules d'arme (VORTEX ×2, SHOCK ×2, RAIL ×2).
- **Destruction sélective** : 22 caisses (50 PV, réapparition 35 s), 10 barils (rayon 3,6 m, réaction en chaîne, réapparition 30 s).
  Les destructions modifient les lignes de tir et la navigation des bots (grille mise à jour à la volée).

## Outils internes
- `npm run balance` → `reports/balance-report.html` : cartes de chaleur déplacements / éliminations / morts superposées au plan.
- Tests automatiques : aucun point de gameplay dans la géométrie, connexité totale, symétrie, pathfinding traversant < 50 ms.

## Cartes suivantes (non commencées)
NEON DISTRICT (rues étroites, surfaces humides, enseignes), THE CORE (obstacles mobiles, impulsions périodiques), DUSTLINE
(zones ouvertes, tempêtes légères réduisant la vision). Le format `MapDef` les supporte sans changement de moteur
(obstacles mobiles : à ajouter comme nouveau type d'objet dynamique).
