---
title: Les pas et la grille
group: Construire une séquence
description: Saisissez des notes, réglez la boucle et choisissez comment le séquenceur parcourt la grille.
order: 5
---

## Sélectionner un pas {#select-a-step}

Cliquez sur un pas pour le sélectionner et afficher ses notes dans l’éditeur. Avec **Pré-écoute** activée, il sonne aussi. Pendant la lecture, un clic sur un pas qui contient quelque chose le met en attente pour qu’il joue juste après, et un clic sur un pas vide ne fait que le sélectionner ; pendant l’enregistrement, il change le pas que l’enregistrement remplit. Sur ordinateur, une copie du pas sélectionné se trouve à l’extrémité droite de la rangée du séquenceur : cliquez dessus pour réentendre le pas alors que la grille a défilé hors de vue.

La pré-écoute fait aussi suivre la lecture à l’éditeur. Désactivez-la pour garder un pas précis ouvert pendant que la séquence tourne.

![Les pas pleins ont du contenu ; les paires colorées marquent les sauts. Le pas 8 est sélectionné.](/screenshots/grid.png)

## Sélectionner plusieurs pas {#select-several}

Maintenez **Shift** et cliquez sur un pas pour sélectionner tous les pas depuis le pas sélectionné jusqu’à celui-ci. Ou tracez un cadre autour de pas, en partant de l’espace entre eux ou autour d’eux ; un pas lui-même ne peut pas en démarrer un, car faire glisser un pas hors du navigateur l’exporte en MIDI. L’éditeur continue d’afficher le premier pas sélectionné.

Faites un clic droit sur un pas, ou un appui long sur un écran tactile, pour ouvrir le menu du pas. Un groupe est ce sur quoi agissent le menu du pas, **Copier**, **Coller** et **Effacer**, ainsi que **Ctrl + C** et **Ctrl + V**. Faites un clic droit sur un pas du groupe pour le garder sélectionné ; sur un pas hors du groupe, pour sélectionner ce pas seul.

- **Copier** prend les pas dans l’ordre de la séquence. **Coller** insère un groupe copié au pas sélectionné, en repoussant les pas suivants pour lui faire de la place ; un pas copié seul remplace toujours le pas sur lequel on le colle. Les pas collés sont sélectionnés ensuite.
- **Insérer avant** et **Insérer après** créent autant de pas vides qu’il y a de pas sélectionnés.
- **Convertir en silence** et **Ignorer** règlent l’état de chaque pas. Un pas vide qui n’est pas un silence n’a rien à copier ni à supprimer : ces deux commandes sont donc inactives pour lui.
- **Exporter le pas en MIDI** écrit le pas que l’éditeur affiche dans un fichier MIDI, comme le fait [Exporter le pas en MIDI](/docs/export).
- **Effacer** vide chaque pas, sauf si tous les pas sélectionnés sont des silences, qui n’ont rien à effacer ; **Supprimer** les retire tous, en refermant les trous.

Chacune de ces commandes s’annule en une seule étape.

Les copies gardent leurs sauts cohérents avec la copie. Un pas copié qui sautait vers un autre pas du groupe saute vers la copie de ce pas, et prend une couleur de saut à lui. Un pas qui sautait vers un pas hors du groupe saute toujours vers lui, et ce pas affiche une icône de cible pour chaque saut qui y mène, en une rangée le long de son bord inférieur, alignée à droite, dans la couleur de chaque saut.

Un pas vide, avec avant lui et après lui un pas qui contient des notes, s’affiche comme un silence, avec l’icône de silence à la place de son numéro. Il joue comme avant ; seul son aspect change.

## Modifier les notes {#notes}

L’en-tête de l’éditeur de pas nomme le pas sélectionné et montre ses notes en un coup d’œil. Servez-vous du chevron à sa gauche pour replier l’éditeur sur son en-tête, ou le rouvrir.

Utilisez **+ Ajouter une note**, puis tapez un nom de note ou faites-le défiler pas à pas. `G#5` règle la hauteur et l’octave ; `D` conserve l’octave existante. L’éditeur peut transposer une note ou tout l’accord d’un demi-ton ou d’une octave. **Copier**, **Coller** et **Effacer** s’appliquent au pas sélectionné.

**Notes/pas** fixe la limite de notes actives, de 1 à 4. La baisser estompe et rend muettes les notes en trop, sans les supprimer. **Rogner l’excédent** supprime ces notes en trop.

## Régler le parcours et le rythme {#sequencer-settings}

| Commande | Comportement |
| --- | --- |
| Taille | De 1 à 64 pas. Les pas au-delà de la taille actuelle sont conservés. |
| Cadence | Durée de chaque pas, de 16 mesures au triolet de triples croches. Au-delà de 1 mesure, chaque nombre pair de mesures jusqu’à 16 est une cadence, sa note marquée du nombre en chiffres romains : 2 mesures s’écrit II, 16 mesures XVI. |
| Direction | Avant, Arrière, directions alternées, Aléatoire ou Aléatoire+. |
| Aléatoire+ | Choisit un pas différent de celui qui vient de jouer. |
| Boucle : Enregistrée | S’arrête au dernier pas qui contient des notes, des CC ou un silence. |
| Boucle : Complète | Inclut toute la grille. |
| Boucle : Personnalisée | S’arrête à la Fin de boucle choisie. |
| Sync des voix | Fait repartir le motif de chaque voix de sa première pastille à chaque pas. |

![Les réglages du séquenceur commandent le rythme et le parcours de la grille, indépendamment des voix.](/screenshots/sequencer.png)
