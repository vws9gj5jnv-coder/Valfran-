# OVERDRIVE — Game Design Document

Version 0.1 (vertical slice). Valeurs exactes : `src/config/*.ts` (source de vérité).

## 1. Pitch
Arena shooter mobile en vue isométrique, 12 joueurs en chacun pour soi, 3 minutes.
Chaque élimination augmente votre puissance **et** votre prime. Plus vous dominez, plus vous êtes visible et chassé.
Votre butin n'est acquis qu'une fois **extrait** sur une zone d'extraction. *Hunt. Dominate. Escape.*

## 2. Piliers → décisions concrètes
| Pilier | Traduction |
|---|---|
| Plaisir immédiat | Tutoriel jouable dès le premier lancement, aucun compte, tir auto-visé disponible en un tap |
| Sensations de déplacement/combat | Accélération 85 u/s², dash exact de 4 m en 0,14 s, i-frames, glissade, recul, hit-flash, sons d'impact distincts |
| Parties courtes et imprévisibles | 180 s, 2 événements « twist » tirés parmi 3, 2 noyaux énergétiques, zones d'extraction tournantes |
| Prise de risque volontaire | Butin « en jeu » perdu à la mort (25 % tombe au sol), bonus d'extraction +10 %/niveau de menace |
| Progression équitable | Aucune statistique achetable ; XP de participation garantie |
| Identité visuelle | Science-fiction industrielle, orange signature, OVERDRIVE reconnaissable en 2 s |

## 3. Boucle de match (mode OVERDRIVE)
1. **Intro 3 s** : compte à rebours, caméra qui plonge sur le joueur. Spawns répartis par échantillonnage du point le plus éloigné, 2 s de protection à GO.
2. **0–60 s — Chasse** : armes, cellules d'énergie (+10 en jeu), premiers duels. À 40 s, annonce du noyau énergétique (atterrit à 45 s : +120 en jeu, soin complet, +40 OVERDRIVE).
3. **60 s — Extraction en ligne** : 2 zones s'ouvrent (les plus éloignées l'une de l'autre). Rester 3 s seul dessus sécurise le butin. À deux sur la zone : *contestée*, progression gelée. Chaque coup reçu retire 0,6 s.
   Une zone utilisée passe en recharge 16 s puis se déplace.
4. **88 s et 128 s — Twists** (2 tirés parmi 3) : *Bounty Reveal* (les 3 plus grosses primes révélées 10 s), *Breach* (volets de service ouverts 25 s), *Overload* (grilles électrifiées en cycle rapide 20 s). Second noyau à 115 s.
5. **150 s — Dernier appel** : toutes les zones s'ouvrent, extraction en 2 s.
6. **180 s — Fin** : les survivants sécurisent 25 % de leur butin en jeu, le reste est perdu. Classement au butin sécurisé.

### Réapparition
Mort → 3 s (caméra sur l'éliminateur) → réapparition au point le plus sûr (distance aux ennemis, hors ligne de vue) avec 2 s de protection, annulée dès qu'on tire.
À la mort : butin en jeu, série et menace remis à zéro, 35 % de la jauge OVERDRIVE conservée, statistiques et XP conservées.

## 4. Économie de prime
| Événement | Gain |
|---|---|
| Élimination | 100 + 50 % du butin en jeu de la victime + bonus de menace de la victime (0/15/35/60/100/160) |
| Assistance (dégâts dans les 5 s) | 30 + 10 % du butin en jeu de la victime |
| Mort de la victime | 25 % de son butin tombe en éclats ramassables par tous |
| Cellule / éclat / noyau | +10 / valeur de l'éclat / +120 |
| Extraction | butin × (1 + 0,1 × niveau de menace) → sécurisé |

**Échange simultané** (deux joueurs s'éliminent dans le même tick) : les deux marquent l'élimination,
mais la prime d'un tueur mort tombe au sol au lieu d'être créditée — résultat indépendant de l'ordre de traitement (testé).

## 5. Niveaux de menace (série depuis la dernière mort/extraction)
| Niv. | Nom | Série | Vitesse | Recharge dash | Dégâts | Prime bonus | Révélation |
|---|---|---|---|---|---|---|---|
| 0 | Rookie | 0 | ×1,00 | ×1,00 | ×1,00 | 0 | — |
| 1 | Hunter | 1 | ×1,03 | ×0,95 | ×1,00 | 15 | — |
| 2 | Predator | 2 | ×1,06 | ×0,85 | ×1,03 | 35 | — |
| 3 | Enforcer | 3–4 | ×1,08 | ×0,80 | ×1,06 | 60 | — |
| 4 | Warlord | 5–7 | ×1,10 | ×0,75 | ×1,09 | 100 | ping toutes les 5 s |
| 5 | Overlord | 8+ | ×1,11 | ×0,72 | ×1,12 | 160 | permanente |

Rendements décroissants, **aucun bonus de PV**. Anti-effet boule de neige :
- **Underdog** : +6 % de dégâts par niveau d'écart contre une cible plus menaçante (plafond +24 %). Un Rookie inflige donc ×1,24 à un Overlord, qui ne lui renvoie que ×1,12.
- Révélation de position, prime croissante, extraction qui remet la menace à zéro (encaisser = renoncer à sa puissance).

## 6. Pourquoi l'extraction « banque » (amélioration assumée du brief §7)
Le brief décrit une extraction qui sécurise les récompenses. Une sortie définitive de l'arène avec 12 joueurs et
180 s viderait la carte en fin de partie et tuerait le rythme. Nous avons retenu une **mise en banque** :
on sécurise sa valeur, on perd sa puissance (menace → Rookie), on reste en jeu. Le dilemme *continuer / encaisser*
se pose plusieurs fois par match (17 extractions par match en moyenne en simulation), et le *Dernier appel*
crée un final tendu. Aucun pari d'argent réel, aucune perte d'argent réel : la « prime » est un score de match.

## 7. Déplacement
- Vitesse 6 m/s, accélération 85 m/s², décélération 55 m/s² (≈ 0,07 s pour atteindre la vitesse max).
- Dash 4 m / 0,14 s, recharge 4 s, i-frames 0,13 s, puis glissade 0,2 s à 135 % de la vitesse (contrôle réduit).
- Collisions par poussée de cercle + projection de vitesse (on glisse le long des murs), sous-pas anti-tunnel.
- Recul (knockback) indépendant du pilotage, amorti en ~0,1 s.

## 8. Armes (vertical slice)
| | VORTEX | SHOCK | RAIL |
|---|---|---|---|
| Rôle | fusil auto polyvalent | dispersion énergétique courte portée | précision à charge |
| Dégâts | 8 / balle, ~10,5 balles/s | 8 plombs × 9 | 18 → 56 selon la charge |
| Portée | 15 m (perte au-delà de 11 m) | 8 m (perte au-delà de 4 m) | 28 m, traverse 1 cible (50 %) |
| Limite | surchauffe (≈ 24 balles, verrou 1,1 s) | chaleur 0,24/tir | recharge 0,55 s, vitesse −30 % en charge |
| Critique (×) | **dans le dos** ×1,3 | **à bout portant** (< 2,6 m) ×1,2 | **relâcher juste après la charge pleine** (fenêtre 0,22 s) ×1,2 |
| Bonus | — | après un dash : dispersion ×0,55, dégâts ×1,15 | laser de visée visible par tous (télégraphe) |

Temps pour éliminer à puissance égale (mesuré en simulation) : **médiane 2,7 s**, quartiles 1,4–4,3 s. Cible du brief : 1,5–3 s.

## 9. Agents
| Agent | Rôle | Capacité | Recharge |
|---|---|---|---|
| BOLT | Mobilité | **Surge** : dash supplémentaire de 5,5 m, indépendant du dash | 8 s |
| TITAN | Défense | **Aegis** : bouclier frontal 130° pendant 2,2 s (bloque projectiles et RAIL), −20 % vitesse | 12 s |
| PULSE | Contrôle | **Repulse** : onde 4 m, 12 dégâts, repousse et détruit les projectiles ennemis proches | 9 s |

## 10. OVERDRIVE
Jauge 0–100 : dégâts infligés (0,08–0,09/pt), élimination +16 (+3 par niveau de menace de la victime),
assistance +6, esquive parfaite +6, cellule +8, extraction +10 ; ×1,5 sous 35 % de PV. 35 % conservés à la mort.
Activation (7 s) : vitesse ×1,22, cadence ×1,3, chaleur divisée par 2 sans verrou, recharges dash ×0,35 et capacité ×0,5,
onde de choc qui repousse sans blesser. Signature : riser + impact sub-bass, accents orange, traînées, aberration chromatique légère (réductible).
Fréquence mesurée : ~1,8 activation par joueur et par match.

## 11. Bots
IA utilitaire (objectifs : combattre, battre en retraite, extraire, collecter, traquer un joueur révélé, enquêter sur un bruit, prendre une arme, explorer)
avec hystérésis. Perception équitable : rayon de vision 16 m + ligne de vue, révélations publiques, ouïe bruitée — jamais de « wallhack ».
Temps de réaction, erreur de visée dérivante, vitesse de rotation limitée, esquives probabilistes décidées une fois par tir.
Profils : Débutant, Agressif, Défensif, Opportuniste, Précis, Expert (+ mannequin d'entraînement). Toujours étiquetés **BOT**.

## 12. Commandes mobiles
- **Double stick** (défaut) : stick gauche dynamique ; stick droit = viser + tirer tant qu'il est tenu (RAIL : maintenir = charger, relâcher = tirer) ; **tap** = tir auto-visé.
- **Assisté** : un gros bouton TIR qui vise automatiquement.
- **Avancé** : stick droit = viser seulement, bouton TIR séparé.
- Dash, capacité, OVERDRIVE (bouton lumineux quand prêt), bouton contextuel PRENDRE (sur un module d'arme).
- Assistance à la visée limitée : magnétisme partiel dans un cône de 8–14°, uniquement vers des cibles visibles.
- Mode gaucher, taille et opacité des boutons, sensibilité, zones de sécurité (encoches) gérées.
- Clavier/souris (ZQSD/WASD, souris, Espace, A/Q, F, E) et manette standard.

## 13. Fin de partie
Classement, statistiques personnelles, XP, records, **6 distinctions** (Meilleur chasseur, Plus grosse prime,
Meilleure précision, Meilleure survie, Extraction remarquable, Tueur de géants), moment fort détecté automatiquement
(élimination multiple, joueur dominant abattu, extraction de dernière seconde, duel gagné à PV critiques, grosse extraction).
Bouton **REJOUER** en un tap. Ton toujours valorisant (« PARTIE TERMINÉE », jamais « DÉFAITE »).

## 14. Progression (vertical slice)
Profil local : niveau, XP (400 + 120 × (niveau − 1) par niveau), statistiques, 10 dernières parties. Attribution idempotente par identifiant de match.
Maîtrises, classement compétitif, collection, défis : Phase 4.

## 15. Modes
| Mode | État |
|---|---|
| OVERDRIVE (12, FFA) | jouable contre bots |
| TRAINING | jouable hors ligne |
| Tutoriel | jouable |
| DUEL, SQUAD, HUNT, CHAOS, PRIVATE ARENA | non commencés (brief : finaliser d'abord le mode principal) |
