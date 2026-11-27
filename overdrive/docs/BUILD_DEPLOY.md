# Compilation, tests et déploiement

## Prérequis
Node 22 (voir `.nvmrc` à la racine du dépôt), npm 10. Pour le test navigateur : Playwright + Chromium.

## Commandes (dans `overdrive/`)
```bash
npm ci                 # dépendances exactes
npm run dev            # serveur de dev (http://localhost:5173, accessible en LAN pour tester sur téléphone)
npm run typecheck      # TypeScript strict
npm test               # Vitest : simulation, IA/carte, tutoriel (30 tests)
npm run balance        # 24 matchs de 12 bots → reports/balance.json + balance-report.html
npm run balance -- --matches 30 --uniform opportunist   # expérience contrôlée armes/agents
npm run build          # typecheck + build de production → dist/
npm run smoke          # parcours navigateur complet sur dist/ (captures dans reports/smoke/)
```
Ajouter `?debug` à l'URL expose des outils de développement (`window.__od.fastForward(s)`, statistiques de rendu).

## Tester sur un téléphone (sans build natif)
`npm run dev` puis ouvrir `http://<IP-de-la-machine>:5173` sur le téléphone (même réseau), en paysage.
Pour le service worker et le plein écran PWA : `npm run build && npm run preview` (HTTPS requis hors localhost
pour l'installation PWA ; utiliser un tunnel HTTPS ou un hébergement statique).

## Hébergement web (PWA)
`dist/` est statique avec chemins relatifs : n'importe quel hébergeur statique convient. Aucun déploiement n'a été effectué.

## Builds natifs avec Capacitor (à exécuter sur macOS pour iOS / avec Android SDK pour Android)
Non réalisables dans l'environnement actuel (pas de Xcode ni d'Android SDK). Procédure :
```bash
npm i -D @capacitor/cli && npm i @capacitor/core @capacitor/ios @capacitor/android @capacitor/haptics
npx cap init OVERDRIVE com.example.overdrive --web-dir dist
npm run build && npx cap add ios && npx cap add android && npx cap sync
npx cap open ios        # Xcode : orientation paysage uniquement, plein écran, signature
npx cap open android    # Android Studio : screenOrientation="sensorLandscape", mode immersif
```
Puis brancher `@capacitor/haptics` dans `src/services/haptics.ts` (seul point d'entrée haptique).
L'identifiant d'application `com.example.overdrive` est un exemple à remplacer.

## Intégration continue
`.github/workflows/overdrive.yml` (déclenché uniquement sur les changements de `overdrive/`) : `npm ci`, typecheck, tests,
build, simulation d'équilibrage courte (échec en cas d'anomalie).

## Serveur multijoueur
Non implémenté (Phase 3). Voir `TDD.md §6` pour l'architecture et `ROADMAP.md` pour les coûts estimés.
