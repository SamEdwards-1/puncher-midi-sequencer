---
title: Les pas et la grille
group: Construire une séquence
description: Saisissez des notes, réglez la boucle et choisissez comment le séquenceur parcourt la grille.
order: 5
---

## Sélectionner un pas {#select-a-step}

Cliquez sur un cercle pour le sélectionner et afficher ses notes dans l’éditeur. Avec **Pré-écoute** activée, il sonne aussi. Pendant la lecture, un clic met ce pas en attente pour qu’il joue juste après ; pendant l’enregistrement, il change le pas que l’enregistrement remplit.

La pré-écoute fait aussi suivre la lecture à l’éditeur. Désactivez-la pour garder un pas précis ouvert pendant que la séquence tourne.

![Les cercles pleins ont du contenu ; les paires colorées marquent les sauts. Le pas 8 est sélectionné.](/screenshots/grid.png)

## Modifier les notes {#notes}

Utilisez **+ Ajouter une note**, puis tapez un nom de note ou faites-le défiler pas à pas. `G#5` règle la hauteur et l’octave ; `D` conserve l’octave existante. L’éditeur peut transposer une note ou tout l’accord d’un demi-ton ou d’une octave. **Copier**, **Coller** et **Effacer** s’appliquent au pas sélectionné.

**Notes/pas** fixe la limite de notes actives, de 1 à 4. La baisser estompe et rend muettes les notes en trop, sans les supprimer. **Rogner l’excédent** supprime ces notes en trop.

## Régler le parcours et le rythme {#sequencer-settings}

| Commande | Comportement |
| --- | --- |
| Taille | De 1 à 64 pas. Les pas au-delà de la taille actuelle sont conservés. |
| Cadence | Durée de chaque pas, de 16 mesures au triolet de triples croches. |
| Direction | Avant, Arrière, directions alternées, Aléatoire ou Aléatoire+. |
| Aléatoire+ | Choisit un pas différent de celui qui vient de jouer. |
| Boucle : Enregistrée | S’arrête au dernier pas qui contient des notes, des CC ou un silence. |
| Boucle : Complète | Inclut toute la grille. |
| Boucle : Personnalisée | S’arrête à la Fin de boucle choisie. |
| Sync des voix | Fait repartir le motif de chaque voix de sa première pastille à chaque pas. |

![Les réglages du séquenceur commandent le rythme et le parcours de la grille, indépendamment des voix.](/screenshots/sequencer.png)
