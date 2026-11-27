# Dépendances et licences

## Embarquées dans le jeu (distribuées aux joueurs)
| Paquet | Version | Licence | Usage | Exploitation commerciale |
|---|---|---|---|---|
| three | 0.170.0 | MIT | rendu WebGL | ✅ (conserver la notice MIT) |
| @fontsource/chakra-petch | 5.1.0 | SIL OFL 1.1 (police Chakra Petch, Cadson Demak) | typographie UI | ✅ (police non revendue seule, notice OFL à inclure) |

## Outils de développement (non distribués)
| Paquet | Version | Licence |
|---|---|---|
| typescript | 5.6.3 | Apache-2.0 |
| vite | 5.4.11 | MIT |
| vitest | 2.1.8 | MIT |
| tsx | 4.19.2 | MIT |
| @types/three, @types/node | — | MIT |
| playwright (fourni par l'environnement, tests seulement) | — | Apache-2.0 |

## Ressources graphiques et sonores
**Aucune ressource externe.** Textures (canvas 2D), modèles (primitives Three.js), effets, sons (synthèse WebAudio)
et musique (séquenceur procédural) sont générés par le code du projet au démarrage : ce sont des créations originales
du projet, sans licence tierce à vérifier.

## Noms et identité
OVERDRIVE, BOLT, TITAN, PULSE, VORTEX, SHOCK, RAIL, INDUSTRIAL ZERO et les noms de bots sont des créations du projet.
**À faire avant publication** : recherche d'antériorité de marque sur « OVERDRIVE » (terme courant, déjà utilisé par
d'autres produits) dans les classes 9/41 et dans les stores — un nom alternatif peut être nécessaire.

## Obligations
Inclure dans l'application un écran « Licences » reprenant la notice MIT de three.js et la licence OFL de Chakra Petch
(prévu Phase 6 ; aujourd'hui documenté ici).
