---
title: Actions de jeu
group: Façonner le jeu
description: Restez sur un pas, changez de parcours ou décalez les notes pendant que la séquence joue.
order: 11
---

## Les quatre actions {#actions}

| Action | Touche | Effet |
| --- | --- | --- |
| Maintenir | H | Garde le pas en cours pendant que les voix continuent de jouer. |
| Sync | Y | Fait jouer la voix sélectionnée à la cadence du séquenceur, une note par pas. |
| Retourner | F | Joue la boucle en descendant ses colonnes plutôt qu’en suivant ses lignes, à partir du pas suivant. Ce sont les mêmes pas que ceux de la boucle non retournée, seulement dans un autre ordre : on descend chaque colonne aussi loin que la boucle l’atteint, puis on passe à la suivante. Une boucle des deux premières lignes d’une grille de 4 de large joue 1, 5, 2, 6, 3, 7, 4, 8 ; une boucle qui s’arrête au milieu de la deuxième ligne, au pas 6, joue 1, 5, 2, 6, 3, 4 ; une boucle contenue dans une seule ligne joue comme si elle n’était pas retournée. La tête de lecture et l’éditeur de pas qui la suit respectent cet ordre. L’enregistrement, lui, continue de descendre la colonne de toute la grille, puis passe du bas de l’une au haut de la suivante : une boucle Enregistrée se remplit donc colonne par colonne. |
| Transposer | T | Applique la valeur Transp. du séquenceur aux nouvelles notes. |

Gardez le bouton ou la touche enfoncés aussi longtemps que vous voulez l’action ; sur un bouton qui a le focus, maintenir Espace ou Entrée fonctionne aussi. Avec **Verrou** activé, un clic (ou Espace ou Entrée sur le bouton) active l’action et le suivant la désactive. Ces touches ne prennent pas la main pendant que vous tapez dans un champ, et **Réglages → Général → Raccourcis d’action à une touche** désactive complètement H, Y, F et T.

## Essayer une variation tenue {#try-a-variation}

Lancez une séquence et maintenez **H** sur un accord sur lequel vous voulez rester. Les voix continuent de dérouler leurs motifs par-dessus. Maintenez **T** pour appliquer la transposition réglée, puis relâchez les deux pour continuer.

Pour faire d’une action une partie du patch, utilisez son engrenage pour ajouter une [modulation](/docs/modulation). Une enveloppe d’action l’emporte sur le bouton sur les pas qui la contiennent ; les autres pas suivent l’état du bouton.
