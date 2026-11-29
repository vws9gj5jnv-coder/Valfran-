# OVERDRIVE

**Hunt. Dominate. Escape.** Arena shooter mobile compétitif : 12 joueurs, 3 minutes, primes et extraction.

> Statut : **Phase 1 — vertical slice jouable** (contre des bots, hors ligne). Le multijoueur en ligne, les comptes et la
> boutique ne sont pas encore implémentés. Détail fonctionnalité par fonctionnalité : [`docs/PROJECT_TRACKER.md`](docs/PROJECT_TRACKER.md).

## Démarrer
```bash
cd overdrive
npm ci
npm run dev        # puis ouvrir l'URL affichée (sur téléphone : même Wi-Fi, mode paysage)
```

| Commande | Rôle |
|---|---|
| `npm test` | 31 tests (simulation, IA/carte, tutoriel, budget de rendu) |
| `npm run balance` | 24 matchs de 12 bots → rapport + cartes de chaleur (`reports/`) |
| `npm run build` | build de production (`dist/`, PWA hors ligne) |
| `npm run smoke` | parcours complet dans Chromium headless avec écran tactile émulé |

## Ce qui est jouable
- Mode **OVERDRIVE** : 12 joueurs (vous + 11 bots étiquetés BOT), carte **INDUSTRIAL ZERO**, 3 armes (VORTEX, SHOCK, RAIL),
  3 agents (BOLT, TITAN, PULSE), dash et esquive parfaite, 6 niveaux de menace, mode OVERDRIVE, extraction, destructibles,
  dangers, événements dynamiques, fin de partie avec distinctions et moment fort, REJOUER en un tap.
- **Tutoriel** interactif au premier lancement (< 2 min, passable) et **Entraînement** sans chrono.
- Commandes tactiles (3 schémas, gaucher, taille/opacité), clavier/souris, manette.
- Paramètres complets (graphismes 4 profils, audio, commandes, accessibilité, langue, confidentialité), 6 langues.

## Commandes clavier
ZQSD / WASD déplacement · souris viser · clic tirer (maintenir pour charger le RAIL) · Espace dash · A (AZERTY) / Q (QWERTY) capacité ·
F OVERDRIVE · E prendre une arme · Échap pause.

## Documentation
| Document | Contenu |
|---|---|
| [GDD](docs/GDD.md) | règles, économie, menace, armes, agents, modes |
| [TDD](docs/TDD.md) | choix du moteur, architecture, simulation, rendu, plan réseau/backend/anti-triche |
| [Direction artistique](docs/ART_DIRECTION.md) | palette, lisibilité, UI, personnages, effets |
| [Équilibrage](docs/BALANCE.md) | méthode, historique, résultats chiffrés |
| [Level design](docs/LEVEL_DESIGN.md) | INDUSTRIAL ZERO |
| [Build & déploiement](docs/BUILD_DEPLOY.md) | commandes, test sur téléphone, Capacitor, CI |
| [Licences](docs/LICENSES.md) | dépendances, ressources (toutes originales) |
| [Problèmes connus](docs/KNOWN_ISSUES.md) | registre |
| [Feuille de route & coûts](docs/ROADMAP.md) | phases restantes, estimation d'infrastructure |
| [Suivi](docs/PROJECT_TRACKER.md) | état de chaque fonctionnalité, tests réalisés, prochaine étape |
