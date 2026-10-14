---
title: Actions de jeu
group: Façonner le jeu
description: Restez sur un pas, changez de parcours ou décalez les notes pendant que la séquence joue.
order: 11
---

## Les quatre actions {#actions}

| Action | Touche | Effet |
| --- | --- | --- |
| Hold | H | Garde le pas courant pendant que les voix continuent leurs motifs. |
| Sync | Y | Fait jouer la voix sélectionnée à la cadence du séquenceur, une note par pas. |
| Flip | F | Dès le pas suivant, parcourt la boucle par colonnes plutôt que par lignes, sans changer les pas inclus. Chaque colonne est parcourue jusqu’à la limite de la boucle, puis la suivante. Sur une grille de largeur 4, deux lignes donnent 1, 5, 2, 6, 3, 7, 4, 8 ; une boucle finissant au pas 6 donne 1, 5, 2, 6, 3, 4 ; une boucle sur une seule ligne ne change pas. La tête de lecture et l’éditeur suivent cet ordre. L’enregistrement descend en revanche toute la colonne, puis repart en haut de la suivante : une boucle Enregistrée qui s’allonge se remplit colonne par colonne. |
| Transpose | T | Applique la transposition du séquenceur aux nouvelles notes. |

Maintenez le bouton ou la touche pendant l’action ; avec le bouton au clavier, Espace ou Entrée fonctionne aussi. Avec **Latch**, un clic, Espace ou Entrée active l’action, le suivant la désactive. Ces touches restent disponibles dans les champs de texte. **Réglages → Général → Raccourcis d’action à une touche** désactive H, Y, F et T.

## Essayer une variation tenue {#try-a-variation}

Lancez une séquence et maintenez **H** sur un accord sur lequel vous voulez rester. Les voix continuent de dérouler leurs motifs par-dessus. Maintenez **T** pour appliquer la transposition réglée, puis relâchez les deux pour continuer.

Pour faire d’une action une partie du patch, utilisez son engrenage pour ajouter une [modulation](/docs/modulation). Une enveloppe d’action l’emporte sur le bouton sur les pas qui la contiennent ; les autres pas suivent l’état du bouton.
