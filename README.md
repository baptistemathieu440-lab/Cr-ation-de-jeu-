# CRISIS COMMAND – Advanced Police Simulator

Jeu de simulation tactique 3D de **maintien de l’ordre** et de gestion de foule, dans le navigateur.
Vous commandez un dispositif de police dans la ville fictive de **Valmont**. Votre priorité est la sécurité de tous :
manifestants, passants, journalistes et agents. Vous devez respecter le cadre légal : dialogue d’abord, force proportionnée,
sommations avant toute dispersion.

> Projet original : la ville, les personnages, les missions, l’interface et les mécaniques sont créés pour ce jeu.

## Démarrage

```bash
npm install
npm run dev        # serveur de développement (http://localhost:5173)
npm run build      # vérification TypeScript + build de production dans dist/
npm run preview    # sert le build de production
npm test           # tests unitaires de la simulation (Vitest)
npm run balance    # passe d’équilibrage : joue chaque mission sans intervention et affiche les statistiques
```

Le build produit un site statique (`base: './'`) déployable sur n’importe quel hébergement.

## Pile technique

| Domaine | Choix |
| --- | --- |
| Langage | TypeScript strict |
| Interface | React 19 + Zustand (état global) |
| 3D | Three.js : géométrie fusionnée, instancing, ombres, ciel en shader, bloom (ultra) |
| Build | Vite |
| Navigation | Grille de navigation, A* (tas binaire) et lissage par ligne de vue ; hachage spatial |
| Audio | Web Audio 100 % procédural ; voix radio en synthèse vocale fr-FR |
| Tests | Vitest (simulation testée sans rendu) |

Aucun fichier binaire n’est utilisé. Textures, modèles, sons et musique sont tous générés par le code.

## Architecture

```
src/
  core/       RNG déterministe (seed), maths, bus d’événements typé
  sim/        Simulation à pas fixe (20 Hz), carte, navigation, formations, commandes sérialisables
  ai/         IA des civils (émotions, contagion, profils), IA policière (états), véhicules, steering
  missions/   Définitions des 10 missions, directeur de mission (phases, événements, objectifs), rapport
  data/       Grades, unités, formations, véhicules, équipements, noms
  game/       Profil de carrière (sauvegarde versionnée), réglages et qualité, GameSession (boucle et entrées)
  render/     Rendu Three.js : ville, personnages instanciés, véhicules, effets, environnement, caméra
  audio/      Moteur audio procédural
  store/      Stores Zustand (application, HUD)
  ui/         Écrans React, HUD, composants, CSS
tests/        Tests unitaires de la simulation
scripts/      Passe d’équilibrage
```

Principes :

- **La simulation est indépendante du rendu.** `Simulation` ne connaît ni Three.js ni React. Le rendu lit l’état, et l’interface reçoit des instantanés (`HudSnapshot`, 6–7 fois par seconde). La simulation tourne donc sans affichage, ce qui permet les tests, l’équilibrage et un futur serveur.
- **Ordres sérialisables.** Chaque action du joueur est un objet `Command` passé à `sim.dispatch()`. Les retards radio y sont simulés. C’est la base prévue pour le multijoueur et les replays.
- **Déterminisme.** Toute la simulation utilise un `Rng` à graine. La même graine et les mêmes ordres donnent la même partie (vérifié par un test).
- **Pas fixe.** La simulation avance à 20 Hz, découplée du framerate. Vitesse de ×0,5 à ×4, pause active.
- **Sauvegarde.** Le profil est versionné (`SAVE_VERSION`) et stocké dans `localStorage`. Il est prêt à être déporté vers un serveur.

## Commandes

| Action | Contrôle |
| --- | --- |
| Caméra | ZQSD / WASD / flèches · A/E rotation · molette zoom · clic molette rotation · bords d’écran (option) |
| Sélection | Clic (unité entière) · Alt/Ctrl+clic (agent individuel) · Maj+clic (ajout) · cadre · touches 1–8, 9 = commandant |
| Déplacement | Clic droit. Clic droit maintenu + glisser pour orienter la formation. Toucher sur écran tactile. |
| Formations | Maj+1…6 : ligne, double ligne, colonne, coin, cercle, dispersée |
| Ordres | H tenir · M dialoguer · O orienter · K secourir · V évacuer · R relève · J rejoindre · U embarquer/débarquer |
| Contrainte | N sommation · I interpeller · P repousser · L lacrymogène · T lanceur d’eau |
| Véhicules | Clic droit déplacer · F conduite manuelle · B gyrophares |
| Jeu | Espace pause · +/− vitesse · Tab tableau de bord · Échap menu · C vue immersive |

Sur écran tactile : pincement pour zoomer, glisser pour déplacer, toucher pour donner un ordre de déplacement.

## Fonctionnalités terminées (vérifiées)

**Ville et monde**
- Ville de Valmont procédurale avec boulevard, avenues, place de l’Hôtel-de-Ville et Préfecture (portique, grilles, drapeaux), parc, quartier commerçant, quartier des Tanneurs, commerces aux vitrines dégradables, mobilier urbain et silhouette lointaine.
- Cycle jour/nuit : ciel en shader, soleil, lune, étoiles, fenêtres éclairées la nuit, lampadaires.
- Météo : dégagé, nuageux, pluie avec sol mouillé, brouillard. La météo influence aussi la foule.

**Personnages et IA**
- Civils de 9 profils : pacifique, déterminé, inquiet, agitateur, casseur, journaliste, passant, supporter, contre-manifestant.
- Chaque civil a une colère et une peur, qui se propagent par contagion. Les civils réagissent à la posture policière, au dialogue, au gaz, à l’eau et au feu.
- Comportements des civils : défiler, se rassembler, scander, fuir, lancer des projectiles, dégrader, affronter, tenter une intrusion, se disperser.
- Agents avec nom, matricule, grade, spécialité, expérience, discipline, fatigue, stress, santé, équipement et historique.
- Machine à états des agents : formation, interpellation, escorte, secours, dialogue, repli.
- Faute individuelle possible sous stress, influencée par la discipline et la caméra-piéton.
- Unités en 6 formations avec 3 postures (dialogue, vigilance, fermeté), pression de la foule et comptes rendus radio.
- Véhicules (fourgon, PC, VSAV, logistique, lanceur d’eau) : pilotage automatique ou manuel, collisions, carburant, usure, gyrophares et sirène, embarquement, évacuation sanitaire.

**Règles et conséquences**
- Indicateurs en temps réel : tension, sécurité des civils, état des agents, confiance du public, procédure, coût, efficacité, médias.
- Contrôle de proportionnalité :
  - sommations obligatoires avant gaz ou eau ;
  - force jugée disproportionnée si la tension est faible ;
  - interpellation justifiée seulement si une infraction a été constatée ;
  - les fautes commises devant des journalistes ont un impact amplifié.
- Conditions d’échec : émeute prolongée, procédure effondrée, effectifs hors de combat, échec d’un objectif principal.

**Missions**
- 10 missions jouables, une par catégorie demandée.
- Chaque mission a : briefing, phases, objectifs principaux et secondaires, contraintes, budget, nombre d’unités limité, récompenses.
- 15 types d’événements aléatoires, dont certains demandent une décision du joueur.
- Rapport de fin de mission :
  - note de S à E et score ;
  - objectifs atteints ou non ;
  - revue de presse et appréciation de la hiérarchie ;
  - enquête administrative et sanctions, ou distinctions ;
  - main courante des incidents et bilan individuel des agents.

**Carrière**
- 6 grades à XP qui débloquent missions, unités, véhicules et formations. Budget et réputation.
- Personnel : recrutement, mutation, repos, indisponibilité après blessure, formations d’unité.
- Parc de véhicules : réparation, plein, achat, réforme.
- Armurerie : stocks, achats, dotations par unité.
- Statistiques et archives des rapports.

**Interface**
- 13 écrans : menu principal avec ville 3D en direct, nouvelle carrière, sélection de mission avec déploiement, chargement par étapes, interface de jeu, tableau de bord (Tab), personnel, véhicules, inventaire, carrière, statistiques, rapports, paramètres. S’y ajoutent l’aide et le rapport de fin de mission.
- HUD :
  - unités, véhicules, objectifs et journal radio (clic pour localiser) ;
  - barre d’ordres contextuelle et fiche d’inspection (agent, civil, véhicule) ;
  - mini-carte cliquable ;
  - cartes de décision et notifications.
- Vue tactique et vue immersive (commandant à pied ou conduite d’un véhicule).

**Audio**
- Ambiance de ville, foule et slogans modulés par la tension, pluie, feu, sirènes.
- Sons d’ordres, de radio, de mégaphone, de gaz, d’impacts et d’interpellations ; musique de menu générative.
- Lecture vocale des messages radio et des sommations (désactivable).

**Qualité**
- 4 préréglages : faible, moyen, élevé, ultra. Ils règlent la résolution, les ombres, l’antialiasing, la taille de la foule (140 à 320), la pluie, les éclairages dynamiques et le bloom.

## Vérifications effectuées

- `npm run build` : TypeScript strict sans erreur, build de production OK.
- `npm test` : 12 tests passent. Ils couvrent :
  - RNG, A*, formations, carte ;
  - déterminisme ;
  - démarrage des 10 missions ;
  - déplacement des unités ;
  - effet du dialogue ;
  - gaz sans sommation (faute) ;
  - interpellation justifiée ou non ;
  - limite des sommations ;
  - rapport et carrière.
- Test de bout en bout avec Playwright dans Chromium. Parcours : menu → nouvelle carrière → mission → chargement → jeu (sélection, ordres, formations, dialogue, sommation, vue immersive, tableau de bord) → pause → abandon → rapport → tous les écrans de gestion. Aucune erreur console.
- La simulation seule coûte environ 0,2 à 0,6 ms par pas avec plus de 200 civils.
- Le test navigateur tourne en rendu logiciel (sans GPU). Le framerate réel sur GPU n’a donc **pas** encore été mesuré dans cet environnement.

## Limites connues et prochaines phases

- **Phase suivante, équilibrage fin.** Ajuster la difficulté de chaque mission à partir de parties réelles. Sans intervention du joueur, les missions échouent volontairement.
- **Multijoueur.** L’architecture est prête (commandes sérialisables, simulation déterministe à graine), mais il n’y a pas encore de réseau.
- **Sauvegarde.** Elle est uniquement locale (localStorage). Il n’y a pas de sauvegarde en cours de mission.
- **Personnages.** Ils sont stylisés, en low-poly instancié. Il n’y a pas de modèles skinnés.
- **Ville.** Une seule ville pour l’instant, Valmont. Les missions en utilisent des quartiers différents.
