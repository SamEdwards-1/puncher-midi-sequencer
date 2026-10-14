---
title: Enveloppes de vélocité et de CC
group: Façonner le jeu
description: Façonnez chaque note et dessinez des changements de contrôleur au fil d’un pas.
order: 9
---

## Modifier la vélocité {#velocity}

Chaque voix a un onglet **Vélocité** sous les pistes de motifs. La tête du bâton marque le début et la vélocité ; sa tige horizontale montre la durée. Faites glisser l’un ou l’autre verticalement pour changer la vélocité. Cliquez sur une tête pour revenir à celle de la voix.

En mode **Dessiner**, balayez plusieurs notes pour peindre leurs vélocités. Les notes proviennent des motifs : on ne peut pas en ajouter ici. La modification touche la pastille qui a produit la note. Les lignes d’accent utilisent **Réglages → Général → Intensité de l’accent**.

![Les bâtons de vélocité sous les notes des voix.](/screenshots/velocity.png)

## Dessiner une enveloppe de CC {#cc-envelope}

Appuyez sur **+** à côté des onglets des couloirs pour ajouter un contrôleur. Réglez son **Numéro de CC** et son **Canal du CC**. En mode Éditer, cliquez sur la ligne pour ajouter un point, ou double-cliquez dans une zone vide. Faites glisser les points pour les déplacer, faites glisser la ligne pour la relever, et cliquez sur un point pour le supprimer. Faites un clic droit sur un point pour régler sa valeur exacte — un nombre, ou l’une des valeurs du réglage quand le CC module un réglage — ou pour le supprimer avec le bouton **×**.

Passez en mode **Dessiner**, ou appuyez sur **B** quand le graphe a le focus, pour peindre des valeurs. Les points s’aimantent à la grille choisie. Maintenez **Alt** pour travailler hors grille.

Passez en mode **Effacer** pour supprimer des points : le pointeur devient une gomme, et un clic sur un point le supprime. Faites glisser sur plusieurs points pour tous les supprimer d’un seul geste, qui s’annule en une seule étape. Sur une enveloppe en paliers, chaque palier plat a deux poignées : son point à gauche et un coin à droite, là où il saute à la valeur suivante. Effacer l’une ou l’autre poignée supprime tout le palier, et la valeur précédente se prolonge à sa place. Les deux poignées s’allument sous la gomme.

![Une enveloppe de CC 74 en rampes sur les notes produites par les voix.](/screenshots/cc-envelope.png)

## Modifier les points au clavier {#keyboard}

Avec Tab, placez le focus sur le graphique CC. Le point actif est entouré ; un lecteur d’écran annonce sa position et sa valeur, par exemple « Point 2 à 1.1.3 : 96 ».

| Touche | Action |
| --- | --- |
| ← / → | Point précédent ou suivant |
| Home / End | Premier ou dernier point |
| Maj + ← / → | Déplacer vers la ligne de grille précédente ou suivante |
| ↑ / ↓ | Changer la valeur de 1, ou d’une valeur du réglage |
| Page Up / Page Down | Changer la valeur de 10, ou de quatre valeurs du réglage |
| Insert ou I | Ajouter un point sur la courbe à la prochaine ligne libre |
| Suppr ou Retour arrière | Supprimer le point |
| Entrée, Maj + F10 ou Menu | Ouvrir la valeur comme au clic droit ; Échap revient au graphique |
| B | Alterner Dessiner et Modifier |

Une série de changements de valeur ou de position sur un même point s’annule en une fois. Les pistes de vélocité ne se modifient pas encore au clavier.

## Choisir paliers ou rampes {#steps-or-ramps}

**Paliers** maintient une valeur jusqu’au point suivant. **Rampes** trace une transition en ligne droite entre les points. Les nouvelles enveloppes utilisent Paliers, ce qui correspond aussi aux messages de contrôleur MIDI entrants.

La première valeur est envoyée quand le séquenceur entre dans le pas. Le reste suit pendant ce pas. Si Maintenir répète le pas, l’enveloppe recommence à chaque répétition.

## Zoomer et changer de pas {#zoom-and-navigation}

Tirez la règle vers le **haut** pour agrandir, vers le **bas** pour réduire, et **latéralement** pour défiler. Les boutons à droite réduisent, agrandissent ou ajustent la vue ; un clic sur la règle centre la vue à cet endroit. Au clavier, Tab vers la règle : **← / →** défile, **Page Up / Page Down** défile d’une vue, **Home / End** va au début ou à la fin du pas, **+**, **−**, **0** agrandit, réduit et ajuste. Le bouton au coin de la règle, au-dessus des touches, réduit le clavier aux notes de la séquence. Les touches qui ne tiennent pas défilent dans le piano roll.

L’onglet CC sélectionné reste ouvert lors d’un changement de pas. Si ce pas ne contient pas ce CC, la piste est vide ; y dessiner crée son enveloppe.
