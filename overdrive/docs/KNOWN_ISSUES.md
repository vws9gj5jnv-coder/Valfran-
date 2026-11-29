# Registre des problèmes connus

| # | Gravité | Problème | Statut / piste |
|---|---|---|---|
| K1 | **Bloquant publication** | Aucune mesure de performance sur appareil réel. Les FPS mesurés en headless (rendu logiciel, 12–22 FPS) ne sont pas représentatifs. | Profilage iPhone/Android milieu de gamme en Phase 2 |
| K2 | **Bloquant publication** | Multijoueur en ligne absent (bots uniquement, clairement signalé dans l'interface). | Phase 3 (conception `TDD.md §6`) |
| K3 | **Bloquant publication** | Aucun test avec de vrais joueurs. | Phase 2 |
| K4 | Majeur | Builds iOS/Android non produits (nécessitent macOS/Xcode et Android SDK, absents de l'environnement). | `BUILD_DEPLOY.md` |
| K5 | Majeur | Haptique inopérante sur iOS Safari (Vibration API absente). | Plugin Capacitor Haptics |
| K6 | Moyen | Sons et musique jamais écoutés par un humain dans cet environnement (aucune sortie audio) : mixage à valider. | Session d'écoute |
| K7 | Moyen | SHOCK sous-performant chez les bots (K/D 0,87 en expérience contrôlée) ; peut être un biais d'IA. | Test humain avant ajustement |
| K8 | Moyen | Les bots contournent peu le bouclier TITAN et utilisent peu les couvertures. | IA Phase 2 |
| K9 | Mineur | Le tramage de la découpe « see-through » est visible (motif) à faible résolution de rendu. | Bruit bleu ou fondu temporel |
| K10 | Mineur | Le tableau de résultats nécessite un défilement sur les très petits écrans (≤ 390 px de haut). | Mise en page compacte |
| K11 | Mineur | Classement, boutique, maîtrise, défis, amis : non implémentés (et donc non affichés, conformément au brief). | Phases 4–5 |
| K12 | Mineur | Le nom « OVERDRIVE » n'a pas fait l'objet d'une recherche de marque. | Avant soumission |
| K14 | Mineur | IK des bras sans contrôle de torsion : rotation de l'avant-bras approximative en gros plan ; visages entièrement casqués (choix assumé, évite l'effet « vallée dérangeante »). | IK avec contrôle de pôle/torsion si nécessaire |
| K13 | Info | Mode plein écran / verrouillage paysage best-effort (refusé par certains navigateurs) ; un écran « tournez l'appareil » s'affiche en portrait. | Natif via Capacitor |
