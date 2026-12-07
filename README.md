# 🍳 COUP D’POÊLE

Jeu de bluff **multijoueur en ligne**, cartoon et absurde, pour **4 à 10 joueurs** (minimum 3), parties d’environ **5 minutes**.
Fonctionne dans le navigateur, sur **téléphone** (joystick tactile) et sur **ordinateur** (clavier).

Les **Patates** préparent le banquet du Roi Brocoli. Parmi elles se cachent des **Frites Masquées** qui les éliminent en douce
(aplaties à la poêle, écrasées au rouleau, plongées dans la friteuse, écrabouillées par une enclume…).

> Jeu original. Personnages, univers et règles sont propres à ce projet.

## Règles en bref

- **Patates** : faire leurs tâches (mini-jeux de quelques secondes) pour remplir la barre « Banquet », ou démasquer toutes les Frites.
- **Frites Masquées** : éliminer les patates sans se faire voir, voyager par les placards secrets, saboter (couper la lumière, mettre le feu à la friteuse).
  Elles gagnent quand elles sont aussi nombreuses que les patates, ou si l’incendie n’est pas éteint à temps (deux extincteurs à activer).
- **Corps retrouvé → Signaler** ou **cloche d’urgence** → réunion : 15 s de discussion (chat), 30 s de vote, éjection du suspect.
- Les éliminés deviennent des **fantômes** : ils traversent les murs, finissent leurs tâches et ne parlent qu’entre fantômes.
- Chaque patate reçoit un **pouvoir** au hasard : 🛡️ couvercle blindé, ⚡ turbo-purée, 👃 flair de chef, 📡 radar.

## Cartes

Le chef de la partie choisit la carte dans le salon :

- 🏰 **Le Château-Cuisine** : une grande cuisine au centre et six pièces autour (trône du Roi Brocoli, cave à fromages, plonge…).
- 🚢 **Le Bateau-Raclette** : un paquebot tout en longueur (salle des machines, pont, cale à fromages, chambre froide, cabine du capitaine…) avec de longs couloirs où il vaut mieux ne pas traîner seul.

## Commandes

| Action | Ordinateur | Téléphone |
| --- | --- | --- |
| Se déplacer | ZQSD / WASD / flèches | joystick à gauche |
| Utiliser (tâche, cloche, placard, réparer) | E ou Espace | bouton jaune |
| Signaler un corps | R | bouton orange |
| Éliminer (Frite) | F | bouton rouge |
| Saboter (Frite) | X | bouton violet |
| Pouvoir | C | bouton bleu |
| Carte | Tab ou M | bouton Carte |

## Lancer en local

Prérequis : Node.js 20+.

```bash
npm install
npm run dev     # serveur (port 3001) + client (http://localhost:5173)
```

Version « production » : `npm run build` puis `npm start` (tout sur http://localhost:3001).
Tests : `npm test` (règles du jeu + vrai multijoueur Socket.IO avec 4 connexions).

## En ligne (Render)

Le serveur Node sert aussi le jeu : une seule adresse. Le fichier `render.yaml` décrit le service
(build `npm ci --include=dev && npm run build`, démarrage `npm start`). Chaque `git push` sur la branche déployée met le jeu à jour.

## Architecture

```
src/shared/   carte, collisions, types réseau (communs au serveur et au navigateur)
server/       Node.js + Socket.IO : salons à code, règles du jeu autoritaires (20 Hz), vision par joueur
src/client/   React (menus, salon, réunions, mini-jeux) + Phaser 3 (carte 2D, personnages, brouillard)
tests/        Vitest : règles + multijoueur réel
```

- Le serveur décide de tout (éliminations, votes, tâches, victoire) et n’envoie à chaque joueur **que ce qu’il voit** :
  impossible de tricher en lisant le réseau pour voir à travers le brouillard.
- Le déplacement est prédit dans le navigateur pour être fluide, puis vérifié par le serveur (vitesse, murs).
- Reconnexion automatique : en cas de coupure ou de rechargement, on revient dans la partie (90 s de délai).

## Limites connues

- On ne peut pas rejoindre une manche déjà commencée (on attend la suivante dans le salon).
- Pas de chat vocal : on discute par écrit pendant les réunions (ou à voix haute si vous êtes dans la même salle !).
- Si le serveur redémarre, les parties en cours sont perdues.
