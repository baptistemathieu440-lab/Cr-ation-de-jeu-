# 🚓 CRISIS COMMAND

Jeu de stratégie **2D vu de dessus**, simple et humoristique, où l’on encadre des manifestations dans la ville imaginaire de Valmont.
Les policiers sont en **bleu**, les manifestants en **rouge**. On joue **seul** ou **jusqu’à 8 joueurs en ligne** grâce à un code de partie.

> Jeu fictif. Aucune personne, organisation ou événement réel n’est représenté.

## Jouer

1. Ouvrez le jeu, choisissez un pseudo.
2. **Jouer seul**, ou **Créer une partie** : un code à 5 caractères s’affiche (ex. `PQWH3`).
3. Vos camarades cliquent sur **Rejoindre une partie** et tapent ce code.
4. L’hôte choisit la mission et clique sur **Lancer la mission**. Chaque joueur contrôle ses propres escouades (anneau à sa couleur).

### Commandes

| Action | Souris / clavier |
| --- | --- |
| Sélectionner une escouade | clic sur un de vos policiers (Maj = ajouter), touches 1-9, Tab = tout |
| Sélection multiple | glisser avec le clic gauche |
| Déplacer | clic sur le sol (ou clic droit) |
| Interpeller | clic sur un manifestant marqué ⚠️ (ou bouton Interpeller + clic) |
| Formation | L = ligne, G = groupe |
| Actions | F = dialoguer, R = repousser, X = stop, H = sirène, C = canon à eau |
| Caméra | molette = zoom, clic droit maintenu / ZQSD / flèches = déplacer, Espace = vue d’ensemble |

### Missions (5 à 7 minutes)

| | Mission | Objectifs principaux |
| --- | --- | --- |
| 👵 | La marche des retraités (pacifique, tutoriel) | amener le cortège sur la place, tension moyenne < 40 |
| 📢 | Manif sous tension | protéger les vitrines, interpeller les casseurs |
| 🏛️ | Protégez la Mairie ! | limiter les intrusions sur le parvis |
| ⚽ | Derby à haut risque | empêcher les deux camps de supporters de se battre |
| 🎶 | Fête de la musique XXL (grande foule) | garder l’ambiance festive, protéger les boutiques |

Des événements aléatoires pimentent chaque partie : manifestant déguisé en banane, chien perdu, livreur de pizza, averse, fanfare, rumeur, renforts…
Score d’équipe et score individuel, 0 à 3 étoiles, classement (serveur + local), 12 succès, XP et grades.

## Lancer en local

Prérequis : **Node.js 20 ou plus**.

```bash
npm install
npm run dev        # serveur multijoueur (port 3001) + client Vite (port 5173)
```

Ouvrez http://localhost:5173. Pour jouer à plusieurs sur le **même réseau Wi-Fi**, les autres ouvrent `http://<IP-de-votre-PC>:5173`.

Version « production » (un seul processus sert le jeu et le multijoueur) :

```bash
npm run build
npm start          # http://localhost:3001
```

Tests : `npm test` (simulation + vrais tests multijoueur Socket.IO avec plusieurs clients).

## Mettre en ligne

### Option A – tout sur Render (le plus simple)
Le serveur Node sert aussi le jeu : une seule adresse à partager.
1. Créez un compte sur https://render.com et connectez ce dépôt GitHub.
2. « New > Blueprint » : Render lit `render.yaml` (build `npm ci --include=dev && npm run build`, démarrage `npm start`).
3. Partagez l’adresse `https://….onrender.com`.

(Railway, Fly.io ou tout hébergeur Node avec WebSocket fonctionne aussi : `npm run build` puis `npm start`, port via la variable `PORT`.)

> Sur l’offre gratuite de Render, le serveur s’endort après une période d’inactivité : le premier chargement peut prendre ~1 minute.

### Option B – frontend sur Netlify + serveur ailleurs
1. Déployez le serveur (option A).
2. Sur Netlify, importez le dépôt (`netlify.toml` est fourni) et ajoutez la variable d’environnement
   `VITE_SERVER_URL = https://votre-serveur.onrender.com`, puis redéployez.
3. Sans cette variable, chaque joueur peut aussi saisir l’adresse du serveur dans **Paramètres**.

## Architecture

```
src/shared/   logique de jeu commune (TypeScript pur) : carte, navigation A*, missions, simulation
server/       Node.js + Socket.IO : salons à code, simulation autoritaire 20 Hz, classement JSON
src/client/   React (menus, HUD) + Phaser 3 (carte 2D) + Zustand (état)
tests/        tests Vitest : simulation, missions gagnables, multijoueur réel
```

- **Serveur autoritaire** : la simulation tourne sur le serveur (20 fois/s) et envoie un instantané compact 10 fois/s à tous les joueurs, qui interpolent l’affichage. Tout le monde voit donc exactement la même chose.
- Les ordres (déplacer, formation, interpeller…) sont vérifiés côté serveur : on ne peut commander que ses propres unités.
- **Reconnexion** : en cas de coupure ou de rechargement de la page, le jeu se reconnecte avec un jeton ; le joueur a 2 minutes pour revenir, sinon ses unités sont confiées à un autre joueur.
- Le **solo** fait tourner la même simulation directement dans le navigateur (pause et vitesse x2 possibles).

## État actuel (honnête)

Fonctionnel et testé :
- menu, paramètres, aide, classement, succès, progression ;
- 5 missions jouables du début à la fin (testées automatiquement : chacune est gagnable) ;
- solo complet dans le navigateur ;
- multijoueur 2–8 joueurs : création/rejoindre par code, salon, chat, lancement par l’hôte, synchronisation en temps réel, unités par joueur, reconnexion — testé avec plusieurs connexions simultanées (tests automatiques + deux navigateurs réels) ;
- classement serveur (fichier `server/data/leaderboard.json`).

Limites connues :
- pas de comptes : la progression est stockée dans le navigateur ;
- on ne peut pas rejoindre une mission déjà commencée (il faut attendre la fin) ;
- le classement serveur est un simple fichier : il est effacé si l’hébergeur gratuit réinitialise le disque ;
- l’interface est pensée pour ordinateur (souris) ; sur tablette c’est jouable mais pas optimisé ;
- les parties sont gardées en mémoire : si le serveur redémarre, les parties en cours sont perdues.
