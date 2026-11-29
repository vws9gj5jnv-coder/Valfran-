# OVERDRIVE — Suivi permanent du projet

> Fichier de suivi exigé par le cahier des charges (§44). Mis à jour à chaque étape.
> Dernière mise à jour : 27/11/2026 — fin de la **Phase 1 (vertical slice)**.

## 1. Vision

Arena shooter mobile compétitif, 12 joueurs, parties de 3 minutes. Boucle centrale : **éliminer pour devenir
puissant, devenir puissant c'est devenir une cible, et rien n'est acquis tant que ce n'est pas extrait.**
Slogan : *Hunt. Dominate. Escape.* Free-to-play sans pay-to-win.

## 2. Décisions techniques (résumé — détail dans `TDD.md`)

| # | Décision | Raison |
|---|----------|--------|
| D1 | **TypeScript + Three.js (WebGL) + Vite** au lieu de Unity | Unity est impossible à installer, licencier et compiler dans l'environnement disponible (conteneur Linux sans GPU, sans éditeur, sans Docker). Écrire du C# non compilable aurait violé la consigne « ne jamais simuler une compilation ». La pile retenue est intégralement compilable, testable et exécutable ici. |
| D2 | **Simulation pure TS, déterministe, sans dépendance au rendu** (`src/sim`) | Le même code tournera sur le serveur autoritaire Node (Phase 3) et servira à la prédiction client. Rend possibles les tests automatisés, la simulation d'équilibrage et les replays. |
| D3 | Simulation à pas fixe 60 Hz côté client (rendu interpolé), 30 Hz prévu côté serveur (paramétrable) | Distance de dash exacte quelle que soit la fréquence (testé à 30 et 60 Hz). |
| D4 | Packaging mobile via **Capacitor** (iOS/Android) + **PWA** | Réutilise 100 % du code ; builds natifs à produire sur une machine macOS/Android SDK (non disponible ici). |
| D5 | **Aucun asset externe** : textures, modèles et sons générés procéduralement | Zéro risque de licence, téléchargement minimal (~216 Ko gzip de JS), identité cohérente. |
| D6 | Configuration d'équilibrage dans `src/config/*` (données, pas de valeurs codées en dur) | Équivalent des ScriptableObjects ; prêt pour la configuration distante. |
| D7 | Extraction = **mise en banque** (on reste dans l'arène) au lieu d'une sortie définitive | Avec 12 joueurs et 180 s, des sorties définitives videraient l'arène. Voir `GDD.md §6`. |

## 3. État des fonctionnalités

Légende : ⬜ Non commencée · 🟨 En développement · 🟩 Implémentée · ✅ Testée (tests automatisés) · 🏁 Validée (tests joueurs réels — **aucune à ce jour**)

### Gameplay (Phase 1)
| Fonctionnalité | État | Preuve / remarque |
|---|---|---|
| Déplacement analogique 360°, accélération/freinage, glissade post-dash | ✅ | `tests/sim.test.ts` (vitesse max < 0,1 s, arrêt < 0,15 s, glissement le long des murs) |
| Dash directionnel, distance exacte, recharge, i-frames | ✅ | distance = 4,0 m à 30 et 60 Hz, pas de traversée de murs |
| Esquive parfaite (frôlement pendant i-frames) | ✅ | test dédié |
| Armes VORTEX / SHOCK / RAIL (chaleur, critiques, dispersion, charge, pénétration) | ✅ | tests par arme |
| Autres armes (TEMPEST, RICOCHET, GRAVITY, NOVA, PHANTOM) | ⬜ | Phase 2/5 — brief : « trois armes parfaitement abouties d'abord » |
| Agents BOLT (Surge), TITAN (Aegis), PULSE (Repulse) | ✅ | tests de capacité |
| Agents ECHO, GHOST, VECTOR | ⬜ | Phase 4 |
| Dégâts, éliminations, assistances, échanges simultanés | ✅ | test « same-tick trade » (aucune valeur dupliquée) |
| Système de prime, mise en jeu / sécurisé | ✅ | tests économie |
| 6 niveaux de menace, rendements décroissants, révélation Warlord/Overlord | ✅ | test des seuils |
| Bonus « underdog » anti-effet boule de neige | ✅ | test |
| OVERDRIVE (jauge, activation 7 s, onde de choc, effets) | ✅ | test cadence +30 % |
| Extraction (60 s, 3 s, contestation, recul sur dégâts, bonus de menace, rotation des zones) | ✅ | 3 tests |
| Fin de partie, bonus de survie 25 %, classement, distinctions, moments forts | ✅ | test « une seule fin, une seule attribution » |
| Destructibles (caisses), barils explosifs en chaîne avec attribution | ✅ | test |
| Portes automatiques, volets « Breach », grilles électrifiées | 🟩 | couverts par le test d'intégration 12 bots |
| Événements dynamiques (noyau énergétique ×2, Bounty Reveal / Breach / Overload) | ✅ | test d'intégration |
| Points d'apparition équitables + protection d'apparition | ✅ | test « spawns écartés > 30 m » |
| Carte INDUSTRIAL ZERO (symétrique, connexe) | ✅ | `tests/ai.test.ts` (symétrie, accessibilité, aucun point dans un mur) |
| Bots IA utilitaire, 6 profils + mannequin, perception équitable | ✅ | match complet 12 bots ; simulateur d'équilibrage |
| Tutoriel interactif < 2 min, passable | ✅ | `tests/tutorial.test.ts` + parcours navigateur |
| Mode Entraînement (sans chrono, hors ligne) | 🟩 | parcours manuel navigateur |

### Présentation
| Fonctionnalité | État | Remarque |
|---|---|---|
| Rendu Three.js : arène fusionnée/instanciée, IBL, ombres (Élevé/Ultra) | 🟩 | vérifié par captures Playwright |
| Opérateurs réalistes skinnés (squelette 18 os, équipement tactique, PBR), LOD menu/jeu, animation procédurale (foulée, IK de l'arme, flinch, chute) | ✅ | captures + test de budget de triangles |
| VFX poolés (traînées, impacts, explosions, débris, anneaux, laser RAIL télégraphié) | 🟩 | captures |
| Caméra dynamique (anticipation, zoom vitesse, secousses réglables, intro/outro, découpe « see-through ») | 🟩 | captures |
| Post-traitement (bloom, étalonnage, signature OVERDRIVE) | 🟩 | profils Standard+ |
| 4 profils graphiques + résolution dynamique | 🟩 | résolution dynamique observée (0,7 en rendu logiciel headless) |
| SFX synthétisés originaux (41 sons) + musique adaptative à 5 couches | 🟩 | aucune erreur console ; **non écouté par un humain dans cet environnement** |
| Haptique (Vibration API ; Capacitor Haptics à brancher) | 🟩 | iOS Safari ne supporte pas la Vibration API |
| HUD complet (prime, menace, fil d'éliminations, bannières, nombres de dégâts, indicateurs hors-écran, vignette PV bas, directions de tir) | 🟩 | captures |
| Commandes tactiles (3 schémas, gaucher, taille/opacité), clavier/souris, manette | ✅ | parcours tactile Playwright (19-26 tirs émis via le stick) |
| Menu, équipement, paramètres complets, profil, résultats, pause | ✅ | parcours Playwright |
| Localisation EN/FR/ES/DE/PT/IT, langue indépendante du système | ✅ | complétude vérifiée par le compilateur |
| Accessibilité : réduction flashs, secousses, 3 modes daltonisme, taille du texte, formes redondantes | 🟩 | |
| PWA hors ligne (service worker) | 🟩 | non testé sur appareil |

### Phases suivantes
| Fonctionnalité | État |
|---|---|
| Serveur autoritaire, prédiction/réconciliation, matchmaking, reconnexion | ⬜ Phase 3 (conception dans `TDD.md §6`) |
| Comptes, sauvegarde cloud, classements, amis | ⬜ Phase 4 (profil local uniquement aujourd'hui) |
| Boutique cosmétique, saisons, replays/clips 9:16 | ⬜ Phase 5 |
| Builds iOS/Android signés, tests appareils réels, conformité stores | ⬜ Phase 6 |

## 4. Tests effectués (réellement exécutés)

| Suite | Résultat | Commande |
|---|---|---|
| Typecheck strict TypeScript | ✅ 0 erreur | `npm run typecheck` |
| Tests unitaires + intégration (31) | ✅ 31/31 | `npm test` |
| Simulation d'équilibrage 24 matchs × 12 bots | ✅ 0 anomalie | `npm run balance` |
| Expérience contrôlée 30 matchs (profil unique, loadouts équilibrés) | ✅ | `npm run balance -- --uniform opportunist` |
| Build production | ✅ | `npm run build` |
| Parcours navigateur complet (Chromium headless, 844×390 tactile, FR) | ✅ 0 erreur console | `npm run smoke` |

**Non effectué (impossible ici) :** tests sur appareils réels, profilage GPU, mesures FPS représentatives
(le rendu headless est logiciel : ~12-22 FPS, non significatif), tests réseau, tests joueurs.

## 5. Problèmes identifiés
Voir `KNOWN_ISSUES.md`.

### Corrections issues des tests navigateur (Phase 1)
| Constat (captures / parcours Playwright) | Correction |
|---|---|
| La couche tactile interceptait les taps sur le bouton **pause** (inaccessible sur téléphone) | HUD placé au-dessus de la couche tactile, interactions limitées aux boutons |
| Scène et métaux quasi noirs (pas d'éclairage d'environnement) | IBL `RoomEnvironment` + lumières rééquilibrées |
| Aberration chromatique permanente, franges sur tous les bords | Aberration réservée à l'OVERDRIVE |
| Personnages minuscules sur petit écran | Caméra rapprochée (23,5 → 19 m) |
| Agent « robot en boîtes », armure noire illisible | Modèle refait : torse en V, épaulières, plaques claires sur combinaison carbone |
| Étiquettes au-dessus des têtes par-dessus le chrono | Calques monde sous les panneaux HUD |
| OVERDRIVE trop envahissant (voile orange sur toute la scène) | Chaleur limitée aux bords, aberration réduite |
| Indicateur de visée quasi invisible | Texture réorientée (fondu le long de la portée) |
| Demande : personnages plus réalistes | Opérateurs humains skinnés en équipement tactique ; épaulières fixées au buste (elles « s'envolaient » en position de tir) ; LOD ajouté après mesure (140 k → 47 k triangles en match) |

## 6. Objectifs de la prochaine étape (Phase 2 — finition du gameplay)
1. **Tests joueurs réels** sur 3 téléphones (bas/milieu/haut de gamme) : contrôles, lisibilité, plaisir.
2. Profilage sur appareil (Safari Web Inspector / Chrome remote debugging) et ajustement des profils.
3. Packaging Capacitor + haptique native iOS.
4. Polissage des sensations : courbes de visée, assistance, timings d'impact (hit-stop visuel local), sons.
5. IA : contournement, utilisation des couvertures, meilleure approche au SHOCK.
6. Préparer la Phase 3 : extraire la boucle de session derrière une interface `Transport` (local / réseau).
