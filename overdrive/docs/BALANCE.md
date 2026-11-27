# OVERDRIVE — Équilibrage

## Méthode
1. Valeurs de départ du brief (§39), puis simulation automatisée avec bots (`npm run balance`).
2. **Expériences contrôlées** : `npm run balance -- --uniform opportunist` donne le même profil d'IA à tous et répartit les
   armes/agents à égalité, pour isoler l'effet du matériel de celui du niveau de jeu.
3. Ajustements par petites touches, puis nouvelle simulation. Les bots sont un **proxy** : toute conclusion doit être
   confirmée par des tests humains (les bots exploitent peu le contournement et l'approche au SHOCK).

## Historique des ajustements (Phase 1)
| Itération | Constat (simulation) | Ajustement |
|---|---|---|
| 1 | 1re élimination à 2,4 s : spawns trop proches | Échantillonnage du point le plus éloigné + 2 s de protection à GO → 4,0 s |
| 1 | ~5 OVERDRIVE/joueur/match : la signature devient banale | Gains divisés (dégâts 0,3→0,08–0,09/pt, élimination 26→16…), 35 % conservés à la mort → ~1,8 |
| 2 | Contrôlé : SHOCK K/D 0,80, RAIL 1,23, TITAN dominant | SHOCK 9 dmg/plomb, portée 8 m ; RAIL 56 dmg, charge 0,75 s, crit ×1,2 ; Aegis 2,2 s / 12 s ; Surge 8 s |
| 3 | Contrôlé : VORTEX 1,05 · SHOCK 0,87 · RAIL 1,07 | Conservé ; SHOCK à valider en test humain (biais IA) |

## Résultats actuels (24 matchs, mélange « Normal », 12 bots)
| Indicateur | Valeur | Cible / commentaire |
|---|---|---|
| Durée d'un combat (1er dégât → élimination) | médiane **2,7 s** (Q1 1,4 · Q3 4,3) | 1,5–3 s ✔ |
| Temps avant la 1re élimination | 4,0 s | rapide (plaisir immédiat) ; surveiller en test humain |
| Éliminations par joueur et par match | 9,3 | rythme soutenu (bots agressifs) |
| Extractions par match | 17,3 · 74 % des joueurs extraient au moins une fois | ✔ le dilemme se pose |
| OVERDRIVE par match | 21,8 (≈ 1,8 / joueur) | ✔ moment signature |
| Esquives parfaites par match | 76 | |
| Niveau de menace max atteint (histogramme 0→5) | 2 · 44 · 130 · 104 · 8 · 0 | Warlord rare, Overlord non atteint entre bots de niveau proche ✔ (« jamais invincible ») |
| Butin sécurisé : vainqueur / médian | 2 951 / 666 | écart lié aux profils d'IA |
| Coût CPU (Node) | sim 0,029 ms/tick · 11 bots 0,045 ms/tick | ≈ 0,5 % d'un cœur par match à 60 Hz |

Expérience contrôlée (30 matchs, profil unique) : VORTEX K/D 1,05 · SHOCK 0,87 · RAIL 1,07 ; TITAN 1,11 · BOLT 0,99 · PULSE 0,91.

## Rapport visuel
`npm run balance` écrit `reports/balance-report.html` : cartes de chaleur des déplacements, éliminations et morts sur le plan
de la carte, plus le résumé complet. (Dossier `reports/` ignoré par git : régénérable.)

## À surveiller en tests humains
- Le SHOCK est-il viable sans l'IA (approche avec dash) ?
- Le bouclier TITAN est-il frustrant à affronter (bots peu enclins à contourner) ?
- Rythme : 9 éliminations/joueur peut paraître « trop de morts » pour des joueurs occasionnels → leviers : régénération,
  dispersion des spawns, PV 100→110.
