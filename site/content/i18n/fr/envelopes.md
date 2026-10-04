---
title: Enveloppes de vélocité et de CC
group: Façonner le jeu
description: Façonnez chaque note et dessinez des changements de contrôleur au fil d’un pas.
order: 9
---

## Modifier la vélocité des notes {#velocity}

Chaque voix a un onglet **Vélocité** sous l’éditeur de pas. La tête d’une sucette marque le début et la vélocité de la note ; sa tige horizontale montre sa durée. Faites glisser l’une ou l’autre verticalement pour changer la vélocité. Cliquez sur une tête pour la ramener à la vélocité de la voix.

En mode **Dessiner**, faites glisser sur plusieurs notes pour peindre leurs vélocités. Les notes viennent des motifs des voix : vous ne pouvez donc pas ajouter de notes dans ce couloir. Les modifications s’appliquent à la pastille de motif qui a produit la note. Les lignes d’accent suivent **Réglages → Général → Intensité d’accent**.

![La voix sélectionnée est vive ; les autres voix restent visibles derrière elle.](/screenshots/velocity.png)

## Dessiner une enveloppe de CC {#cc-envelope}

Appuyez sur **+** à côté des onglets des couloirs pour ajouter un contrôleur. Réglez son **Numéro de CC** et son **Canal du CC**. En mode Éditer, cliquez sur la ligne pour ajouter un point, ou double-cliquez dans une zone vide. Faites glisser les points pour les déplacer, faites glisser la ligne pour la relever, et cliquez sur un point pour le supprimer. Faites un clic droit sur un point pour régler sa valeur exacte — un nombre, ou l’une des valeurs du réglage quand le CC module un réglage — ou pour le supprimer avec le bouton **×**.

Passez en mode **Dessiner**, ou appuyez sur **B** quand le graphe a le focus, pour peindre des valeurs. Les points s’aimantent à la grille choisie. Maintenez **Alt** pour travailler hors grille.

Passez en mode **Effacer** pour supprimer des points : le pointeur devient une gomme, et un clic sur un point le supprime. Faites glisser sur plusieurs points pour tous les supprimer d’un seul geste, qui s’annule en une seule étape. Sur une enveloppe en paliers, chaque palier plat a deux poignées : son point à gauche et un coin à droite, là où il saute à la valeur suivante. Effacer l’une ou l’autre poignée supprime tout le palier, et la valeur précédente se prolonge à sa place. Les deux poignées s’allument sous la gomme.

![Une enveloppe de CC 74 en rampes sur les notes produites par les voix.](/screenshots/cc-envelope.png)

## Choisir paliers ou rampes {#steps-or-ramps}

**Paliers** maintient une valeur jusqu’au point suivant. **Rampes** trace une transition en ligne droite entre les points. Les nouvelles enveloppes utilisent Paliers, ce qui correspond aussi aux messages de contrôleur MIDI entrants.

La première valeur est envoyée quand le séquenceur entre dans le pas. Le reste suit pendant ce pas. Si Maintenir répète le pas, l’enveloppe recommence à chaque répétition.

## Zoomer et passer d’un pas à l’autre {#zoom-and-navigation}

Faites glisser la règle vers le **haut** pour zoomer, vers le **bas** pour dézoomer, et **sur le côté** pour faire défiler. Le bouton du clavier réduit le piano roll aux touches utilisées dans la séquence.

L’onglet de CC sélectionné reste ouvert quand vous changez de pas. Sur un pas sans ce CC, il apparaît comme un couloir vide. Dessiner dedans crée l’enveloppe pour ce pas.
