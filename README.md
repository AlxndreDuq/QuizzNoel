# Quizz de Noël 🎄

Application de quiz multijoueur pensée pour un repas de Noël en famille : les questions s'affichent sur la **télé**, chaque joueur répond depuis son **téléphone**, un **présentateur** pilote la partie depuis sa tablette.

L'application tourne **en local**, sur le Wi-Fi de la maison : pas de compte, pas d'inscription, pas d'accès Internet nécessaire.

---

## Principe

- Le quiz se joue **tout au long du repas**. Il est découpé en plusieurs **manches thématiques** (des petits quiz : « Cinéma », « Musique », « Histoire de la famille », etc.) lancées à différents moments.
- Les questions sont préparées à l'avance dans l'interface Admin et rangées par **thématique**. Au moment de lancer une manche, le présentateur choisit la **thématique** et le **nombre de questions** : le serveur **tire au hasard** les questions parmi celles de cette thématique.
- Pour chaque question à 4 choix, le serveur **mélange l'ordre des réponses** ; les questions à 2 choix gardent leur ordre (ex. Vrai / Faux).
- Pour rejoindre la partie, un joueur se connecte au réseau Wi-Fi, ouvre l'adresse de l'application sur son téléphone et **saisit simplement son prénom**.
- Les points s'**accumulent sur l'ensemble des manches**.
- **Entre les manches**, la télé affiche le **classement et les scores de la manche qui vient de se jouer uniquement**. Seul le **classement de fin de partie** cumule toutes les manches.
- **À la fin du repas**, on affiche le classement final puis les [statistiques](#statistiques) (voir [Fin du repas](#fin-du-repas)).

  On peut ainsi finir 1er des deux premières manches et quand même dernier au classement final.

## Types de questions

| Type | Nombre de choix | Bonnes réponses |
|------|-----------------|-----------------|
| QCM 4 choix | 4 | 1 seule |
| QCM 2 choix (ex. vrai/faux) | 2 | 1 seule |
| **Blindtest** | aucun : un **buzzer** | le **titre** du morceau, et éventuellement l'**artiste**, donnés à voix haute et validés par le présentateur |

Un blindtest a **toujours un extrait audio (MP3)**, et pas de chrono. Voir [Blindtest](#blindtest).

### Affichage des choix

Les téléphones sont trop petits pour afficher le texte des réponses. Chaque choix est donc représenté par un **symbole de couleur** :

- la **télé** affiche le texte de chaque réponse, précédé de son symbole ;
- le **téléphone** du joueur affiche seulement les **gros boutons symbole + couleur** (2 ou 4 selon le type de question).

| Choix | Symbole | Couleur |
|-------|---------|---------|
| A | ★ Étoile | Rouge |
| B | ♥ Cœur | Vert |
| C | ● Rond | Doré |
| D | ▲ Sapin | Bleu |

Les couleurs sont volontairement **désaturées** (tons doux plutôt que vifs), tout en restant assez foncées pour que le texte blanc reste lisible.

Pour une question à 2 choix, seuls les deux premiers (★ et ♥) sont utilisés.

### Support de la question

Chaque question a **toujours un énoncé texte**. Elle peut en plus être accompagnée d'un média :

| Média | Exemples | Formats acceptés |
|-------|----------|------------------|
| *(aucun)* | Questions classiques | – |
| **Image** | Photo, affiche, capture… | JPG, PNG, GIF |
| **Vidéo** | Extraits de films, de séries, références… | MP4 |
| **Audio** | Blind tests | MP3 |

- Les fichiers sont **envoyés sur le serveur** depuis l'interface Admin et stockés localement. Il n'y a **aucun lien externe** : tout fonctionne sans Internet.
- Les médias sont **affichés / lus sur la télé** (image et son). Les téléphones des joueurs n'affichent que les boutons de réponse.
- **Pas de taille maximale** pour les fichiers (on veillera simplement à ne pas mettre de fichiers trop lourds).
- **Les réponses sont bloquées tant que le média n'est pas chargé** sur la télé : les boutons des téléphones restent inactifs (et le présentateur ne peut lancer ni le chrono ni l'extrait) jusqu'à ce que l'image, la vidéo ou l'audio soit prêt. Personne n'est ainsi désavantagé par un chargement lent.

### Temps limite et déroulement d'une question

**Questions texte et image** : un **chrono** limite le temps des joueurs pour répondre. Sa durée est réglable question par question dans l'interface Admin (**30 secondes** par défaut).

1. La question et les choix de réponse s'affichent sur la télé. Les réponses sont encore **bloquées** sur les téléphones.
2. Le présentateur **lit la question et les réponses à voix haute**.
3. Le présentateur **lance le chrono** depuis sa tablette, ce qui **débloque les réponses** sur les téléphones.
4. À la fin du chrono, les réponses sont fermées. **Si tous les joueurs ont répondu avant**, le chrono s'arrête aussitôt, sans attendre la fin du temps (les joueurs écartés par le présentateur ne sont pas attendus).
5. Le présentateur décide alors de **relancer le chrono** ou de **passer à la suite**. Relancer le chrono rouvre les réponses pour les joueurs qui n'ont pas encore répondu ; ceux qui ont déjà répondu ne peuvent pas changer leur réponse.

**Questions vidéo et audio** : **pas de chrono**.

1. La question et les choix de réponse s'affichent sur la télé. Les réponses sont encore **bloquées** sur les téléphones.
2. Le présentateur **lit la question et les réponses à voix haute**.
3. Le présentateur **lance l'extrait** depuis sa tablette, ce qui **débloque les réponses** : les joueurs peuvent répondre pendant la lecture.
4. À **tout moment** (pendant la lecture ou une fois l'extrait terminé), le présentateur peut **remettre l'extrait au début** et le rejouer, autant de fois qu'il le souhaite.
5. C'est le présentateur qui décide quand **passer à la suite**.

**Passer à la suite** : quand le présentateur passe à la suite, les réponses sont fermées et :

- la **télé** affiche **la bonne réponse** ;
- le **téléphone de chaque joueur** affiche les **points qu'il vient de gagner** sur cette question, avec une **petite couronne 👑** s'il a été le premier à trouver la bonne réponse.

Les points gagnés sur la question ne sont **pas affichés sur la télé**.

### Blindtest

À la place des choix de réponse, chaque téléphone affiche un **gros buzzer**.

1. La question s'affiche sur la télé (par défaut « Quel est ce morceau ? »). Les buzzers sont **fermés**.
2. Le présentateur **lance l'extrait** : la musique démarre sur la télé et les **buzzers s'ouvrent**.
3. Le **premier joueur qui buzze prend la main** :
   - la **musique se met en pause** ;
   - la télé affiche **en grand le nom du joueur** qui a buzzé ;
   - les **buzzers des autres joueurs sont bloqués** ;
   - le joueur donne sa réponse **à voix haute**.
4. Le présentateur **attribue les points** au joueur qui a la main : **titre trouvé** et / ou **artiste trouvé** (voir le [barème](#barème-de-points)). Le titre et l'artiste ne peuvent être trouvés qu'une fois chacun : un joueur peut par exemple trouver le titre, et un autre l'artiste plus tard. Un second appui sur le bouton annule (erreur de manipulation). La télé indique qui a trouvé le titre / l'artiste, sans dévoiler la réponse.
5. Le présentateur **débloque les buzzers** : la **musique reprend** là où elle s'était arrêtée. Le joueur qui vient d'avoir la main **ne peut pas rebuzzer tant qu'un autre joueur n'a pas buzzé** ; ensuite, il est de nouveau libre.
6. Le présentateur peut **passer à la suite à tout moment**, comme pour les autres questions : la télé affiche alors le **titre et l'artiste**, et chaque téléphone les points gagnés.

Si la partie est mise en pause pendant qu'un joueur a la main, la musique reste arrêtée à la reprise jusqu'au déblocage des buzzers.

## Barème de points

Le barème est **le même pour toutes les questions**. Toutes ses valeurs sont **réglables depuis l'interface Admin**, dans le tableau du barème :

| Réglage | Quand | Valeur par défaut |
|---------|-------|-------------------|
| **Points de base** | Bonne réponse | 100 points |
| **Bonus de rapidité – 1er** | 1re bonne réponse arrivée | +10 points |
| **Bonus de rapidité – 2e** | 2e bonne réponse arrivée | +5 points |
| **Bonus de rapidité – 3e** | 3e bonne réponse arrivée | +3 points |

Pour chaque question :

- **Bonne réponse** → le joueur gagne les **points de base**.
- **Bonus de rapidité** → s'ajoute aux points de base pour les **3 premiers** joueurs à répondre correctement, selon l'**ordre d'arrivée** (et non selon le temps écoulé). À partir du 4e, pas de bonus.
- **Mauvaise réponse ou pas de réponse** → 0 point.

Seules les bonnes réponses comptent dans le classement de rapidité : un joueur qui répond vite mais faux ne prend pas de place.

**Blindtest** : pas de bonus de rapidité, les points sont attribués par le présentateur à partir des **points de base** :

- **titre trouvé** → **100 %** des points de base (100 points par défaut) ;
- **artiste trouvé** → **+50 %** des points de base (50 points par défaut) ;
- les deux → 150 % (150 points par défaut) ;
- un joueur qui a buzzé sans rien trouver → 0 point.

À ces points s'ajoutent les **bonus / malus manuels** attribués par le présentateur.

## Les 4 interfaces

### 📱 Joueur (téléphone)
- Voir **en permanence son score actuel** (total de tous les points gagnés depuis le début du repas), affiché uniquement sur **son propre téléphone**, en permanence, quelle que soit l'étape de la partie.
- Rejoindre la session en saisissant son prénom.
- Revenir dans la partie (après le plat, après une déconnexion…) en **sélectionnant son nom** dans la liste des joueurs déjà inscrits.
- Répondre en appuyant sur l'un des **boutons symbole + couleur** (le texte des réponses est lu sur la télé).
- Blindtest : appuyer sur le **gros buzzer** dès qu'il reconnaît le morceau. Le téléphone indique s'il **a la main** (buzzer doré : « Donne ta réponse à voix haute »), si **un autre joueur a buzzé**, ou s'il doit **attendre qu'un autre joueur buzze** avant de pouvoir rebuzzer.
- Savoir si sa réponse a bien été prise en compte.
- Pendant une manche, l'**écran du téléphone reste allumé** (pas de mise en veille).
- À la fin de chaque question, voir les **points qu'il vient de gagner**, avec une **couronne 👑** s'il a répondu juste en premier.
- À la fin du repas, voir **ses statistiques personnelles** (voir [Statistiques par joueur](#par-joueur)).

### 📺 Télé (écran partagé)
Affichage visible par toute la tablée :
- écran d'accueil avec un **QR code** pour rejoindre la partie et la liste des joueurs connectés ;
- la question en cours, le **texte de chaque réponse avec son symbole de couleur**, et le chrono (questions texte et image) ;
- l'**image** de la question, ou la **lecture de la vidéo / de l'audio** (extrait, blind test) ;
- à la fin de la question, la **bonne réponse** (les autres réponses sont assombries) ;
- **entre les manches** : le classement et les scores **de la manche qui vient de se terminer uniquement** (pas de classement général) ;
- **à la fin du repas** : le classement final et les scores, puis les **distinctions**.

**Mise en page d'une question** :
- **Sans image ni vidéo** (questions texte et audio) : en haut à gauche le **chrono en rond** avec les secondes restantes à l'intérieur, au centre l'**énoncé**, à droite le **numéro de la question** sur le total (ex. `3/5`). Le reste de l'écran est occupé par les **réponses en gros blocs** de couleur.
- **Avec image ou vidéo** : le chrono et le numéro restent aux mêmes endroits, et l'**image ou la vidéo**, la plus grande possible, prend leur place au centre. L'**énoncé**, en plus petit, est juste en dessous, puis les **blocs de réponses** occupent le reste.
- Le présentateur peut **agrandir l'image ou la vidéo** : elle occupe alors tout l'écran (en hauteur comme en largeur, même si l'image d'origine est petite), l'énoncé et les réponses sont masqués ; le chrono et le numéro de question restent dans les coins, par-dessus.
- Questions vidéo / audio : pas de chrono (c'est l'extrait qui donne le rythme) ; le rond affiche 🎬 ou 🎵, qui s'anime pendant la lecture.
- **Blindtest** : à la place des réponses, un message invite à buzzer ; quand un joueur buzze, son **nom s'affiche en très grand**. Des pastilles indiquent qui a trouvé le titre / l'artiste (et les points gagnés). À la fin de la question, le **titre et l'artiste** s'affichent en grand.

L'affichage télé tient **toujours en une seule page, sans défilement** : l'image s'adapte à la place restante, les classements passent sur deux colonnes au-delà de 10 joueurs, et si le contenu dépasse encore (texte très long, beaucoup de joueurs), la taille du texte est réduite automatiquement.

### 🎤 Présentateur (tablette)
Télécommande de la partie, utilisée depuis une tablette sur le même réseau.

**Onglet Partie**
- **Lancer une manche** : choisir la **thématique** et le **nombre de questions**. Le serveur tire ensuite les questions au hasard parmi celles de la thématique choisie.
  - **Pas de doublons** : une question déjà jouée pendant le repas n'est plus jamais tirée.
  - **Réponses mélangées** : pour chaque question **à 4 choix** tirée, le serveur **mélange l'ordre des choix de réponse**. La bonne réponse ne se trouve donc pas toujours au même endroit (ni sur le même symbole). Les questions **à 2 choix** gardent l'ordre saisi dans l'Admin (ex. Vrai / Faux).
  - On peut lancer **plusieurs manches sur la même thématique** (par exemple si une manche est passée trop vite) : seules les questions pas encore jouées sont tirées.
  - S'il ne reste pas assez de questions, un petit message d'erreur l'indique : « Il n'y a que X questions disponibles sur cette thématique ».
- Voir **la question en cours et ses choix de réponse** directement sur la tablette, pour les **lire à voix haute**.
- Recevoir une **petite notification** chaque fois qu'un joueur répond à la question.
- Questions texte et image : **lancer le chrono** après avoir lu la question (débloque les réponses), puis le **relancer** si besoin à la fin. Une fois le chrono lancé, le **temps restant** est affiché en permanence sur la tablette.
- Questions vidéo / audio : **lancer l'extrait** après avoir lu la question (débloque les réponses), puis le **remettre au début** à tout moment pour le rejouer, autant de fois que nécessaire.
- **Blindtest** : la tablette affiche la **réponse attendue** (titre et artiste). Après avoir lancé l'extrait, le présentateur reçoit une notification quand un joueur buzze, puis : **« Titre trouvé »** / **« Artiste trouvé »** pour attribuer les points au joueur qui a la main, et **« Débloquer les buzzers »** pour relancer la musique et rouvrir les buzzers (sauf pour le joueur qui vient d'avoir la main). Il peut **passer à la suite** quand il le souhaite. Une fois la réponse affichée, il peut **reprendre l'extrait** ou le remettre au début pour l'écouter en entier.
- Questions image / vidéo : **agrandir le média** sur la télé (bouton « 🔍 Agrandir »), puis le **réduire**. Ce n'est pas du plein écran : l'image ou la vidéo prend tout l'écran, l'énoncé et les réponses sont masqués, le chrono et le numéro de question restent affichés dans les coins. Le média repasse en taille normale à chaque nouvelle question et quand la bonne réponse s'affiche (on peut le réagrandir ensuite).
- **Passer à la suite** (affiche la bonne réponse sur la télé et les points gagnés sur chaque téléphone), puis à la question suivante.
- Afficher sur la télé le classement et les scores de la manche qui vient de se jouer.
- **Terminer la partie** à la fin du repas (voir [Fin du repas](#fin-du-repas)).
- **Mettre en pause** la partie à tout moment (chrono et extrait arrêtés, pause affichée sur la télé et les téléphones), puis la reprendre.
- **Mettre fin à la manche** à tout moment, même s'il reste des questions. Les questions tirées mais pas encore jouées **reviennent dans la réserve** de la thématique et pourront être tirées dans une prochaine manche. Une question affichée mais dont le chrono / l'extrait n'a jamais été lancé y retourne aussi (personne n'a pu y répondre).
- Quand la partie est en pause à cause d'une déconnexion, décider de **continuer sans le joueur**.

**Menu Joueurs** (menu hamburger ☰, accessible depuis l'écran de la partie)
- Voir la liste des joueurs, **qui est connecté** et, pour chacun, ses **points sur la manche** (la manche en cours, ou la dernière jouée entre deux manches) et son **total sur toutes les manches**.
- Voir pour chaque joueur s'il **a répondu ou non** à la question en cours (blindtest : s'il **a buzzé**). Le présentateur ne voit **pas la réponse choisie**.
- **Modifier le score** d'un joueur avec des **bonus / malus** (en cas de souci technique, de litige, etc.). Donné sur l'écran de classement d'une manche, le bonus / malus compte pour **cette manche** et le classement affiché sur la télé se met à jour aussitôt (de même pour le classement final et les distinctions).

### 🛠️ Admin (création des questions)
- Créer, modifier et supprimer les **thématiques**.
- Ajouter, modifier et supprimer des questions, chacune rattachée à une thématique (énoncé texte, type 2 ou 4 choix, bonne réponse).
- Type **Blindtest** : saisir le **titre du morceau** (obligatoire) et l'**artiste** (facultatif ; sans artiste, seul le titre rapporte des points), et téléverser l'**extrait MP3** (obligatoire). L'énoncé « Quel est ce morceau ? » est proposé par défaut.
- Ajouter si besoin un média en **téléversant le fichier** : image (JPG, PNG, GIF), vidéo (MP4) ou audio (MP3).
- Régler pour chaque question le **temps limite** des questions texte et image (30 s par défaut).
- Régler le **barème** dans un tableau, valable pour toutes les questions :

  | Réglage | Valeur par défaut |
  |---------|-------------------|
  | Points de base (bonne réponse) | 100 |
  | Bonus de rapidité – 1er | 10 |
  | Bonus de rapidité – 2e | 5 |
  | Bonus de rapidité – 3e | 3 |
- **Nouvelle partie** (onglet Partie) : efface joueurs, scores et manches pour recommencer ; les thématiques, questions et le barème sont conservés.

## Fin du repas

1. Le présentateur **termine la partie**.
2. La télé affiche le **classement final** et les **scores** des joueurs.
3. Le présentateur **annonce le classement** à voix haute.
4. Le présentateur appuie sur **« Passer à la suite »**.
5. Les **statistiques par joueur** s'affichent sur le **téléphone** de chaque joueur, et les **distinctions** s'affichent sur la **télé**.

## Connexions et déconnexions

### Entre les manches

Entre deux manches, les joueurs posent leur téléphone pour manger : **c'est normal qu'ils quittent la session**. Cela ne met rien en pause.

Au début de la manche suivante, chacun rouvre l'application, **sélectionne son nom** et reprend là où on en était, avec tous ses points. Sur le même téléphone, la reconnexion est même **automatique** (le téléphone se souvient du joueur).

### Pendant une manche

Pour éviter qu'un téléphone qui se met en veille ne coupe la connexion (et ne mette toute la partie en pause), l'interface joueur **garde l'écran du téléphone allumé** pendant une manche.


1. Si un joueur se déconnecte, **toute la partie se met en pause** : la télé et les téléphones des joueurs affichent la pause, le chrono de la question en cours est arrêté et l'extrait vidéo / audio en cours de lecture est mis en pause.
2. Le joueur peut **tenter de se reconnecter** : il rouvre l'application et **sélectionne son nom** au lieu d'en créer un nouveau.
3. Dès qu'il est reconnecté, **le jeu sort de la pause** et reprend là où il s'était arrêté (chrono et extrait compris).
4. Si le joueur ne revient pas, le **présentateur** peut décider de **continuer sans lui** depuis sa tablette.
5. Un joueur écarté peut **revenir plus tard** de la même façon. Il garde les points déjà gagnés mais **ne gagne rien pour les questions manquées** (elles comptent comme « pas de réponse »).

## Statistiques

Chaque réponse est enregistrée (choix, bonne ou mauvaise, ordre d'arrivée, temps de réponse, points gagnés), ce qui permet de calculer de nombreuses statistiques. Elles sont affichées **uniquement à la fin du repas**. Entre les manches, on n'affiche que le classement et les scores de la manche qui vient de se jouer.

| Statistiques | Où |
|--------------|----|
| Par joueur | Sur le **téléphone de chaque joueur** (ses propres statistiques) |
| Distinctions | Sur la **télé** |

### Par joueur

Affichées sur le **téléphone** du joueur à la fin du repas.

- Classement général et **nombre total de points**.
- **Plus longue série** de bonnes réponses d'affilée.
- Nombre et **pourcentage de bonnes réponses**.
- Nombre de fois où il a été **le premier** à trouver la bonne réponse.
- Points gagnés grâce aux **bonus de rapidité**.
- **Temps de réponse moyen** et **réponse la plus rapide** (pour le fun, n'entre pas dans le barème).
- **Meilleure manche** (thème de prédilection) et **pire manche**.

Pour un **blindtest**, compte comme bonne réponse le fait d'avoir trouvé le titre et / ou l'artiste ; le « premier à trouver » est le premier à avoir buzzé parmi ceux qui ont marqué, et le temps de réponse est le temps jusqu'à son premier buzz. Un joueur qui n'a pas buzzé est compté comme n'ayant pas répondu.

### Distinctions de fin de repas
Petits titres attribués à partir des statistiques, par exemple :
- 🏆 **Champion** – 1er du classement final ;
- ⚡ **L'éclair** – le plus souvent premier à répondre juste ;
- 🔥 **En feu** – la plus longue série de bonnes réponses ;
- 🎯 **Le sniper** – le meilleur pourcentage de bonnes réponses ;
- 🐢 **Le philosophe** – le temps de réponse moyen le plus long.

## Design

- **Thème de Noël**, avec le **vert** et le **rouge** comme couleurs principales.
- Typographie **Merriweather** sur toutes les interfaces, embarquée dans l'application (paquet `@fontsource-variable/merriweather`) : elle s'affiche à l'identique sur tous les appareils, sans connexion Internet.
- **Fond en tartan** (motif écossais, image `client/public/background.jpg`) sur les interfaces. L'image est en portrait : sur les écrans en largeur (télé, tablette, PC), elle est tournée de 90° au lieu d'être agrandie.
- Sur la **télé**, de **petites étoiles dorées et blanches tombent** en décor, derrière le contenu.

Le design sera précisé au fur et à mesure du projet, selon ce qu'on préfère.

## Stack technique

| Couche | Technologie |
|--------|-------------|
| Front (les 4 interfaces) | **Angular** |
| Back | **Node.js** |
| Temps réel (questions, réponses, pause, scores) | **Socket.IO** |
| Base de données | **SQLite**, via l'ORM **Prisma** |

Le schéma de la base est entièrement décrit dans le code (schéma Prisma) et les **migrations sont appliquées automatiquement** au démarrage du conteneur : il n'y a jamais rien à créer ou modifier à la main dans la base.

Le fichier SQLite et les médias téléversés (images, vidéos, audios) sont stockés dans des **volumes Docker** : les thématiques, les questions, leurs médias et les scores sont conservés quand on arrête et relance l'application.

## Lancement

Tout se lance avec Docker : **double-cliquer sur `demarrer.bat`** à la racine du projet (ou lancer `.\demarrer.ps1` dans PowerShell). Le script détecte l'adresse IP du PC sur le Wi-Fi, l'enregistre dans le fichier `.env` (pour le QR code) puis lance :

```bash
docker compose up -d --build --force-recreate
```

Le serveur Node.js sert à la fois l'API, Socket.IO et l'application Angular, sur le port **3000**.

Ensuite, sur n'importe quel appareil connecté au Wi-Fi de la maison, ouvrir `http://<IP-de-l-ordinateur>:3000` :

| Interface | Adresse | Appareil |
|-----------|---------|----------|
| Joueur | `/` | Téléphones des joueurs |
| Télé | `/tele` | Navigateur de la télé (ou PC branché dessus) |
| Présentateur | `/presentateur` | Tablette du présentateur |
| Admin | `/admin` | PC, pour préparer les quiz avant le repas |

> Les joueurs n'ont pas besoin de taper l'adresse : ils scannent le QR code affiché sur la télé (voir [Réseau](#réseau)). Le script `demarrer.bat` affiche aussi l'adresse dans sa fenêtre.

Au premier lancement de la télé, appuyer sur **« Activer l'écran télé »** : les navigateurs bloquent le son tant qu'on n'a pas touché la page.

Pour arrêter l'application (les données sont conservées) :

```bash
docker compose down
```

Après une mise à jour du code, reconstruire l'image :

```bash
docker compose up -d --build
```

## Développement

Sans Docker, avec Node.js 20+ :

```bash
# Serveur (port 3000) — la première fois : npm install puis npx prisma migrate dev
cd server
npm run dev

# Front Angular (port 4200, redirige /api, /media et /socket.io vers le serveur)
cd client
npm start
```

| Commande | Rôle |
|----------|------|
| `cd server && npx prisma migrate dev --name <nom>` | Créer une migration après une modification de `prisma/schema.prisma` |
| `cd server && npm run typecheck` | Vérifier les types du serveur |
| `cd client && npx ng build` | Build de production du front |

## Réseau

Tous les appareils (PC, télé, tablette, téléphones) se connectent au **Wi-Fi de la maison**. Il n'est **pas nécessaire de désactiver le pare-feu** : il suffit d'autoriser le port de l'application.

### Préparer le PC (une seule fois)

1. **Passer le Wi-Fi en réseau « Privé »** : Paramètres → Réseau et Internet → Wi-Fi → le réseau de la maison → Type de profil réseau → **Privé**. En mode « Public », Windows bloque les connexions venant des autres appareils.
2. **Autoriser le port 3000 dans le pare-feu**, dans un PowerShell lancé **en administrateur** :

   ```powershell
   New-NetFirewallRule -DisplayName "Quizz Noel" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Private
   ```

   Pour retirer cette règle après le repas :

   ```powershell
   Remove-NetFirewallRule -DisplayName "Quizz Noel"
   ```

### Le jour du repas

- **Désactiver la mise en veille du PC**, sinon l'application s'arrête. Le PC peut être relié à la box en Wi-Fi ou par câble.
- **Lancer le quiz avec `demarrer.bat`** : l'adresse IP du PC peut changer d'un jour à l'autre, et le script la détecte à chaque lancement. Pour qu'elle ne change plus, on peut réserver une adresse fixe au PC dans les réglages de la box.
- **Tout le monde sur le même réseau Wi-Fi que le PC.** Éviter le **Wi-Fi invité** de la box, qui empêche souvent les appareils de communiquer entre eux. Un téléphone resté en 4G/5G ne trouvera pas l'application.

### QR code

L'écran d'accueil de la télé affiche un **QR code** contenant l'adresse de l'application (`http://<IP-du-PC>:3000`). Les joueurs le **scannent avec l'appareil photo** de leur téléphone pour rejoindre la partie, sans rien taper.

Sous le QR code, l'adresse est aussi écrite en clair. C'est l'adresse de l'**interface joueur** (sans `/tele`).

Docker ne voit pas l'adresse du PC sur le Wi-Fi. L'adresse du QR code est donc trouvée ainsi :

1. si la télé ouvre la page via l'IP du PC (`http://<IP-du-PC>:3000/tele`), c'est cette adresse ;
2. sinon (télé ouverte via `localhost`), l'adresse par laquelle un appareil du réseau (tablette, téléphone…) a déjà joint le serveur ;
3. sinon, l'adresse détectée par `demarrer.bat` au lancement (`PUBLIC_URL` dans le fichier `.env`).

Tant qu'aucune adresse n'est connue, la télé réessaie toutes les 5 secondes : le QR code apparaît dès qu'elle est trouvée.
