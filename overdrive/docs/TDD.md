# OVERDRIVE — Technical Design Document

## 1. Choix du moteur (ADR-001)

**Contexte.** Le brief recommande Unity LTS + C# + URP. L'environnement de développement disponible est un conteneur
Linux sans GPU, sans éditeur Unity, sans Docker et sans possibilité d'activer une licence Unity. Aucun code Unity ne
pouvait y être compilé ni testé.

**Décision.** TypeScript 5.6 (strict) + Three.js r170 (WebGL 2) + Vite 5, empaqueté pour iOS/Android avec Capacitor.

**Conséquences.**
- ✅ Tout est réellement compilé, testé (Vitest) et exécuté dans un vrai navigateur (Playwright/Chromium).
- ✅ Simulation partagée client/serveur (Node) → prédiction client sans réécriture (avantage net sur Unity + serveur séparé).
- ✅ Itération instantanée, téléchargement initial < 1 Mo (hors police : ~216 Ko gzip de JS).
- ⚠️ WebView mobile : moins de marge GPU qu'un moteur natif → budgets stricts (§7), profilage sur appareil indispensable.
- ⚠️ Haptique iOS et achats intégrés nécessitent des plugins natifs Capacitor (Phase 4/6).
- 🔁 **Portage Unity possible** : la simulation (`src/sim`, `src/config`, `src/ai`) est sans dépendance au rendu et se
  traduit presque ligne à ligne en C#. Si un portage est décidé, la valeur conservée est la conception, l'équilibrage
  et les tests (à transposer en NUnit).

## 2. Arborescence
```
overdrive/
  src/
    core/        maths 2D sans allocation, RNG déterministe (mulberry32)
    config/      données d'équilibrage : armes, agents, menace, match, graphismes, carte
    sim/         simulation autoritaire pure (world, physics, combat, objectives, results, types)
    ai/          navigation A* (grille 0,5 m), cerveau de bot utilitaire, profils, gestionnaire
    game/        assemblage d'un match (humain + bots)
    render/      Three.js : renderer, arène, personnages, VFX, particules, caméra, post, showroom
    input/       contrôleur tactile/clavier/manette, assistance de visée
    audio/       moteur WebAudio, SFX procéduraux, musique adaptative
    ui/          HUD, écrans, styles
    app/         flux applicatif, session (boucle de jeu), feedback, tutoriel
    services/    stockage, paramètres, profil, télémétrie locale, haptique
    i18n/        6 langues, typées
  tests/         Vitest (sim, IA/carte, tutoriel)
  scripts/       balance-sim.ts (simulation d'équilibrage), smoke.mjs (parcours navigateur)
  docs/          ce dossier
```
Séparation stricte : `sim` ne connaît ni le DOM ni Three.js ; `render`/`ui`/`audio` lisent l'état et consomment les
événements de simulation, ne l'écrivent jamais.

## 3. Simulation
- **Pas fixe** : 60 Hz côté client (`WorldConfig.tickRate`), rendu interpolé (`prev → cur` par `alpha`). Prévu 30 Hz côté serveur.
- **Déterminisme** : aucune utilisation de `Math.random`/`Date` ; même graine + mêmes entrées ⇒ même partie (testé).
- **Entrée** : `InputCmd` par joueur et par tick (mouvement, visée, tir maintenu, actions à front montant). Humains, bots et
  futur réseau produisent exactement le même type.
- **Ordre d'un tick** : phase → joueurs (minuteurs, visée, actions, mouvement, arme) → séparation → projectiles → morts →
  objets (portes, destructibles, dangers, ramassages, extraction, événements) → morts → révélations → fin.
- **Collisions** : murs AABB + piliers cercles dans une grille uniforme 2 m ; caisses/barils/portes testés directement.
  Lancers de rayons « balayés » (rayon du projectile), résolution par poussée + projection de vitesse, sous-pas anti-tunnel.
- **Morts différées** : les dégâts sont appliqués immédiatement, les morts résolues en lot sur instantané ⇒ échanges
  simultanés indépendants de l'ordre, aucune récompense dupliquée.
- **Événements** : `SimEvent` (union discriminée) émis pendant le tick ; consommés par rendu, audio, HUD, bots, tutoriel ; futurs messages réseau.
- **Coût mesuré** (Node, ce conteneur) : 0,03 ms/tick pour 12 joueurs, + 0,045 ms/tick pour 11 bots.

## 4. IA
- `NavGrid` : grille 0,5 m gonflée du rayon joueur, A* octile sans coupe de coin, lissage par ligne de vue « épaisse »,
  rafraîchissement incrémental quand une caisse/un baril/un volet change d'état, surcoût des grilles électrifiées actives.
- `BotBrain` : perception (0,1 s), décision utilitaire (0,25 s, hystérésis), micro de combat (portée idéale par arme,
  strafing, évitement d'obstacles et de dangers), esquive des projectiles et du laser RAIL, capacités, OVERDRIVE, déblocage.

## 5. Rendu
- **Arène** : géométrie statique fusionnée par matériau (≈ 15 draw calls), caisses/barils/cellules en `InstancedMesh`.
- **Textures procédurales** (canvas 2D) : béton, métal brossé, conteneur ondulé, bandes de danger, grille, dégradés.
- **Éclairage** : hémisphère + soleil directionnel (ombres PCF en Élevé/Ultra, frustum qui suit l'action) + IBL
  `RoomEnvironment` (indispensable pour les métaux) + flaques de lumière additives + 2 lumières ponctuelles poolées (explosions).
- **Découpe « see-through »** : injection `onBeforeCompile` dans les matériaux hauts ; les fragments entre la caméra et le
  joueur sont tramés (Bayer 4×4) dans un cercle autour de lui.
- **Personnages** : maillages skinnés procéduraux (squelette de 18 os, poids lissés aux coudes/genoux/cou), 5 matériaux
  PBR partagés par un seul squelette (5 draw calls + arme), cartes de normales/rugosité générées au démarrage.
  **LOD** : modèle complet (~12 k triangles) pour le gros plan du menu, modèle allégé (~2,0–2,5 k) en jeu ; budget vérifié
  par `tests/render.test.ts`. Animation procédurale : foulée, torsion bassin/buste, IK analytique à 2 os pour tenir l'arme,
  recul, flinch directionnel, chute à la mort. Mesuré en match (12 joueurs) : ~47 k triangles, ~115 draw calls (profil Standard).
- **VFX** : 2 systèmes de particules `GL_POINTS` (additif / prémultiplié) à capacité fixe, traînées instanciées, pools de
  quads (flashs, anneaux, rayons, brûlures), débris instanciés à physique simple.
- **Post** : bloom (Élevé/Ultra), passe d'étalonnage + signature OVERDRIVE (aberration radiale + impulsion), OutputPass ACES.
- **Résolution dynamique** : moyenne glissante du temps de trame, −10 % après 1,5 s trop lente, +5 % après 4 s confortable.

## 6. Multijoueur temps réel (Phase 3 — conception, non implémenté)
- **Transport** : WebSocket (TLS) pour démarrer ; migration WebTransport/datagrammes évaluée quand le support iOS le permet.
  Bibliothèque serveur : `ws` sur Node 22, un processus par cœur, plusieurs matchs par processus.
- **Autorité** : le serveur exécute `World` à 30 Hz avec les `InputCmd` horodatées des clients ; il est seul à décider des
  dégâts, morts, récompenses et extractions (`buildResult` côté serveur, attribution idempotente par `matchId`).
- **Client** : prédiction du joueur local en rejouant ses `InputCmd` non acquittées sur l'état serveur (même code de mouvement) ;
  réconciliation douce (lissage d'erreur < 0,25 m, accroche au-delà) ; interpolation des joueurs distants avec 100 ms de retard ;
  projectiles distants générés à partir des événements `shot` (même RNG de dispersion transmise par graine de tir).
- **Compensation de latence** : rembobinage limité à 150 ms pour le RAIL (hitscan) ; projectiles simulés côté serveur sans rembobinage.
- **Bande passante** : snapshots delta quantifiés (positions 1 cm, angles 1/256 tour) + événements fiables ; cible < 8 ko/s/joueur.
- **Robustesse** : tolérance aux pertes (redondance des 3 dernières entrées), reconnexion avec reprise de l'état (60 s), un joueur
  déconnecté est remplacé par un bot pour l'équilibre du match, fin de partie validée serveur.
- **Tests prévus** : bancs de latence 20/50/100/150/200 ms, gigue, 1–5 % de pertes, coupures 2–10 s (proxy `tc netem`).

## 7. Budgets de performance (cibles, à valider sur appareil)
| Profil | Résolution | Ombres | Post | Particules | FPS |
|---|---|---|---|---|---|
| Économie | DPR ≤ 1 × 0,8 | non | non | 400 | 30 |
| Standard | DPR ≤ 1,5 | non (ombres disque) | étalonnage | 900 | 60 |
| Élevé | DPR ≤ 2 | 1024² | + bloom | 1600 | 60 |
| Ultra | DPR ≤ 3 | 2048² | + bloom, AA | 2400 | 120 |

Mesuré dans le navigateur headless (rendu **logiciel** SwiftShader, non représentatif) : ~115 draw calls et ~47 k triangles
en plein combat à 12 joueurs (opérateurs réalistes en LOD bas). Zéro allocation dans les boucles chaudes (pools, tableaux typés).
**Aucun objectif de FPS n'est déclaré atteint** : profilage sur appareils réels requis (Phase 2/6).

## 8. Audio
WebAudio débloqué au premier geste. 41 SFX synthétisés hors ligne (`OfflineAudioContext`) au démarrage puis joués comme
buffers ; bus SFX / musique / annonces, compresseur maître, spatialisation 2D (atténuation + panoramique), limitation de voix,
suspension en arrière-plan. Musique : séquenceur à anticipation (124 BPM, ré mineur), 5 couches pilotées par l'intensité.

## 9. Backend & comptes (Phase 4 — conception)
- Services : API HTTP (auth invité → liaison Apple/Google), profils, inventaire, monnaies, classements, historique, amis,
  signalements, configuration distante, saisons. PostgreSQL + Redis (classements/matchmaking), files de matchs.
- Toute récompense/transaction est calculée et écrite serveur, avec clés d'idempotence (`matchId`, `transactionId`).
- Achats : validation des reçus App Store Server API / Google Play Developer API côté serveur uniquement.
- Environnements dev / prod séparés, secrets en coffre (jamais dans le client ni le dépôt), sauvegardes quotidiennes + PITR,
  migrations versionnées, journaux structurés.

## 10. Sécurité & anti-triche (plan)
Serveur autoritaire ⇒ vitesse, téléportation, cadence, recharges et dégâts ne sont jamais acceptés du client.
Validation des `InputCmd` (bornes, cadence), limitation de débit API, détection statistique (précision/réaction anormales sur
fenêtres glissantes) menant à revue humaine — jamais de sanction définitive sur un seul indicateur. Signalements + procédure de contestation.

## 11. Plateformes
- **PWA** : manifeste paysage plein écran, service worker cache-first (entraînement et bots hors ligne).
- **Capacitor** (à faire sur macOS + Android SDK) : `npx cap add ios/android`, verrou paysage, plein écran immersif,
  plugin Haptics (le module `services/haptics.ts` est l'unique point d'entrée), IAP via plugin officiel en Phase 5.
- Zones de sécurité : `viewport-fit=cover` + `env(safe-area-inset-*)` sur HUD et commandes.

## 12. Analytics
Télémétrie **locale** uniquement dans cette version (désactivable, aucune donnée personnelle) : durée, temps avant 1re élimination,
taux d'extraction, éliminations par source, résultats du joueur, FPS moyen/p5, profil graphique, étapes du tutoriel.
Le simulateur d'équilibrage produit les mêmes indicateurs à grande échelle + cartes de chaleur.
