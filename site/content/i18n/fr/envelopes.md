---
title: Enveloppes de vélocité et de CC
group: Façonner le jeu
description: Façonnez chaque note et dessinez des changements de contrôleur au fil d’un pas.
order: 9
---

## Modifier la vélocité des notes {#velocity}

Chaque voix a un onglet **Vélocité** sous les pistes de motif. La tête d’une sucette marque le début et la vélocité de la note ; sa tige horizontale montre sa durée. Faites glisser l’une ou l’autre verticalement pour changer la vélocité. Cliquez sur une tête pour la ramener à la vélocité de la voix.

En mode **Dessiner**, faites glisser sur plusieurs notes pour peindre leurs vélocités. Les notes viennent des motifs des voix : vous ne pouvez donc pas ajouter de notes dans ce couloir. Les modifications s’appliquent à la pastille de motif qui a produit la note. Les lignes d’accent suivent **Réglages → Général → Intensité d’accent**.

![La voix sélectionnée est vive ; les autres voix restent visibles derrière elle.](/screenshots/velocity.png)

## Dessiner une enveloppe de CC {#cc-envelope}

Appuyez sur **+** à côté des onglets des couloirs pour ajouter un contrôleur. Réglez son **Numéro de CC** et son **Canal du CC**. En mode Éditer, cliquez sur la ligne pour ajouter un point, ou double-cliquez dans une zone vide. Faites glisser les points pour les déplacer, faites glisser la ligne pour la relever, et cliquez sur un point pour le supprimer. Faites un clic droit sur un point pour régler sa valeur exacte — un nombre, ou l’une des valeurs du réglage quand le CC module un réglage — ou pour le supprimer avec le bouton **×**.

Passez en mode **Dessiner**, ou appuyez sur **B** quand le graphe a le focus, pour peindre des valeurs. Les points s’aimantent à la grille choisie. Maintenez **Alt** pour travailler hors grille.

Passez en mode **Effacer** pour supprimer des points : le pointeur devient une gomme, et un clic sur un point le supprime. Faites glisser sur plusieurs points pour tous les supprimer d’un seul geste, qui s’annule en une seule étape. Sur une enveloppe en paliers, chaque palier plat a deux poignées : son point à gauche et un coin à droite, là où il saute à la valeur suivante. Effacer l’une ou l’autre poignée supprime tout le palier, et la valeur précédente se prolonge à sa place. Les deux poignées s’allument sous la gomme.

![Une enveloppe de CC 74 en rampes sur les notes produites par les voix.](/screenshots/cc-envelope.png)

## Modifier les points au clavier {#keyboard}

Placez le focus sur le graphe avec Tab pour modifier une enveloppe de CC sans souris. Un point est actif : il est cerclé, et un lecteur d’écran le nomme avec sa position et sa valeur, par exemple « Point 2 à 1.1.3 : 96 ».

| Touche | Action |
| --- | --- |
| ← / → | Point précédent ou suivant |
| Home / End | Premier ou dernier point |
| Shift + ← / → | Déplacer le point sur la ligne de grille précédente ou suivante |
| ↑ / ↓ | Augmenter ou diminuer la valeur de 1, ou passer à la valeur suivante du réglage |
| Page Up / Page Down | Augmenter ou diminuer la valeur de 10, ou de quatre valeurs du réglage |
| Insert ou I | Ajouter un point sur la ligne, à la prochaine ligne de grille libre |
| Delete ou Backspace | Supprimer le point |
| Enter, Shift + F10 ou la touche Menu | Ouvrir la valeur du point, comme un clic droit ; Esc revient au graphe |
| B | Basculer entre Dessiner et Éditer |

Une série de changements de valeur ou de temps sur un même point s’annule en une seule étape. Les couloirs de vélocité n’ont pas encore d’édition au clavier.

## Choisir paliers ou rampes {#steps-or-ramps}

**Paliers** maintient une valeur jusqu’au point suivant. **Rampes** trace une transition en ligne droite entre les points. Les nouvelles enveloppes utilisent Paliers, ce qui correspond aussi aux messages de contrôleur MIDI entrants.

La première valeur est envoyée quand le séquenceur entre dans le pas. Le reste suit pendant ce pas. Si Maintenir répète le pas, l’enveloppe recommence à chaque répétition.

## Zoomer et passer d’un pas à l’autre {#zoom-and-navigation}

Faites glisser la règle vers le **haut** pour zoomer, vers le **bas** pour dézoomer, et **sur le côté** pour faire défiler. Sans faire glisser, servez-vous des boutons dézoomer, zoomer et tout afficher, à l’extrémité droite de la règle, et cliquez sur la règle pour y centrer la vue. Au clavier, placez le focus sur la règle avec Tab : **←** / **→** font défiler, **Page Up** / **Page Down** font défiler d’une vue entière, **Home** / **End** vont au début ou à la fin du pas, et **+**, **−** et **0** zooment, dézooment et affichent tout. Le bouton dans le coin de la règle, au-dessus des touches, réduit le piano roll aux touches utilisées dans la séquence. Les touches qui ne tiennent pas défilent à l’intérieur du piano roll.

L’onglet de CC sélectionné reste ouvert quand vous changez de pas. Sur un pas sans ce CC, il apparaît comme un couloir vide. Dessiner dedans crée l’enveloppe pour ce pas.
