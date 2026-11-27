# Feuille de route restante et coûts estimés

## Phase 2 — Finition du gameplay (prochaine)
- Tests joueurs (5–8 personnes extérieures, observation silencieuse, grille confusion / frustration / plaisir).
- Profilage sur 3 appareils de référence, calibrage des profils graphiques et de la résolution dynamique.
- Sensations : courbe du stick de visée, micro hit-stop visuel local, kick de caméra par arme, sons retravaillés après écoute.
- IA : couvertures, contournement, approche au SHOCK, coordination opportuniste.
- 2 armes supplémentaires (TEMPEST, NOVA) avec la même exigence de finition.

## Phase 3 — Multijoueur
Serveur Node autoritaire (même `World`), WebSocket, prédiction/réconciliation, interpolation, compensation RAIL, matchmaking
par région/MMR, parties privées, reconnexion, remplacement par bot, bancs de latence et de charge.

## Phase 4 — Expérience complète
Comptes (invité → Apple/Google), sauvegarde cloud, ECHO/GHOST/VECTOR, maîtrise armes/agents, classement Bronze→Overlord,
amis, invitations, défis, paramètres de notifications (natifs).

## Phase 5 — Contenu & commercialisation
NEON DISTRICT, THE CORE, DUSTLINE ; cosmétiques ; boutique (IAP officiels, prix affichés, aucun coffre payant aléatoire) ;
pass saisonnier cosmétique ; replays + clips 9:16 ; localisation relue par des natifs.

## Phase 6 — Optimisation & publication
Builds signés, conformité App Store / Google Play (confidentialité, suppression de compte, notices de licence), tests
appareils, accessibilité, lancement progressif (soft launch régional).

---

## Coûts d'infrastructure estimés (Phase 3+) — **aucun service n'a été déployé ni souscrit**
Hypothèses : serveur 30 Hz ; coût CPU mesuré de la simulation + bots ≈ 0,04 ms par tick et par match (Node, ce conteneur),
réseau et sérialisation dominants en pratique ; on retient prudemment **40 matchs simultanés par vCPU** et
**8 ko/s par joueur** sortant.

| Échelle (pic simultané) | Matchs | Calcul | Bande passante sortante | Base + cache + divers | Estimation mensuelle |
|---|---|---|---|---|---|
| Test fermé (200 joueurs) | ~17 | 1–2 VM 2 vCPU | ~1,6 Mo/s | instance managée minimale | **≈ 60–120 €** |
| Soft launch (2 000) | ~170 | 3–5 VM 4 vCPU (2 régions) | ~16 Mo/s (≈ 40 To/mois au pic continu, beaucoup moins en réel) | Postgres + Redis managés | **≈ 600–1 500 €** |
| Lancement (20 000) | ~1 700 | flotte autoscalée (Agones/K8s ou équivalent), 4–6 régions | à négocier (egress = 1er poste) | HA + sauvegardes | **≈ 6 000–15 000 €** |

Ordres de grandeur seulement (tarifs publics des grands fournisseurs, variables). À affiner avec un test de charge réel.
Toute souscription payante sera soumise à validation préalable.
