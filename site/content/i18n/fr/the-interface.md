---
title: Se repérer
group: Pour commencer
description: Le séquenceur trace le parcours. La grille contient les notes. Les voix en font une interprétation.
order: 3
---

## La fenêtre {#the-window}

La fenêtre tient en une colonne : les réglages du **séquenceur** en une rangée tout en haut, puis la **grille**, l’**éditeur de pas**, les **couloirs de motif** des voix — avec les réglages de la voix ouverte dans sa carte — et le **piano roll**, l’un sous l’autre. La barre du haut contient les menus Fichier et Édition, les réglages, le transport et le tempo.

La colonne défile d’un seul bloc. La rangée du séquenceur disparaît la première. La grille reste en haut en rétrécissant au fil du défilement, et le piano roll grandit jusqu’au bas de la fenêtre.

![Les zones principales de PUNCHER : le séquenceur, la grille avec l’éditeur de pas, les couloirs de motif et le piano roll en dessous, et les voix. Ouvrez n’importe quelle capture pour la voir de plus près.](/screenshots/midiseq.png)

## Éditeur de pas {#step-editor}

L’éditeur de pas se trouve sous la grille. Son en-tête indique le numéro, la gamme, la cadence et les notes du pas sélectionné, avec **Copier**, **Coller**, **Effacer** et l’état du pas. Servez-vous du chevron à sa gauche pour replier l’éditeur sur cet en-tête et laisser plus de place aux couloirs et au piano roll. Déplié, il liste les notes à modifier, avec le [saut](/docs/jumps) du pas. Voir [Pas et grille](/docs/steps#notes).

## Réglages d’une voix {#voice-settings}

Ouvrez une voix — cliquez sur l’une de ses pastilles, ou sur son numéro et son instrument au début de son couloir — et sa carte contient ses réglages : **Muet** et **Solo** à côté de son nom, puis une bande en haut : la baguette **Préréglages**, puis ses réglages en groupes joints — le nombre de pastilles de son motif avec sa cadence, sa règle et sa vélocité ; son **Gate**, la durée de chaque note ; sa transposition avec son ajustement à la gamme — et son instrument et son canal MIDI. Quand la carte est trop étroite pour tout afficher, le canal et l’instrument passent derrière le bouton **⋯** au bout de la bande. La baguette ouvre le panneau **Préréglages** de la voix sous sa carte : des rythmes nommés à choisir, des champs euclidiens, et des retouches comme Inverser et Doubler. Voir [Préréglages de rythme](/docs/voices#rhythm-presets). Sur téléphone, le bouton de réglages de la voix ouverte affiche ses réglages dans une feuille. Voir [Voix et motifs](/docs/voices).

![Chaque voix a son onglet. Les réglages de la voix sélectionnée remplissent le panneau sous les onglets.](/screenshots/voice-tabs.png)

## Pastilles du motif {#pattern-dots}

Sous l’éditeur de pas, chaque voix a un couloir de **pastilles de motif** : son rythme. Les quatre couloirs partagent seize colonnes, si bien que leurs pastilles s’alignent. Une pastille colorée joue une note et une pastille grise est muette. Les pastilles estompées se trouvent au-delà de la fin d’un motif plus court. Cliquez sur une pastille pour l’allumer ou l’éteindre et ouvrir sa voix avec les options de la pastille, comme le ratchet, la probabilité et la [condition](/docs/voices#dot-conditions), dans une bande sous ses pastilles. Faites un clic droit dessus, ou un appui long sur un écran tactile, pour ouvrir sa voix sans la basculer. Une bande marque les pastilles que le pas atteint ([bandes de cadence](/docs/voices#pace-bands)), et des chevrons signalent les voix qui jouent la même note en même temps ([collisions](/docs/voices#collisions)). Le chiffre à l’extrémité droite d’un couloir, comme **2×** ou **¼×**, indique combien de fois son motif se déroule en un pas.

Chaque couloir commence par le numéro et l’instrument de la voix ; cliquez dessus pour sélectionner cette voix et ouvrir sa carte, et de nouveau pour la fermer. À côté, **Muet** coupe cette voix et **Solo** la fait jouer seule. Les flèches de l’en-tête **Motifs** au-dessus des couloirs importent et exportent les motifs des quatre voix. Voir [Modifier le motif](/docs/voices#pattern-dots).

![Quatre couloirs de motif, un par voix, avec au début son numéro, son instrument, Muet et Solo.](/screenshots/pattern-dots.png)

## Éditeur d’enveloppes {#envelope-editor}

Sous les couloirs, l’éditeur d’enveloppes montre le pas sélectionné sous forme de piano roll des notes que jouent les voix. Il occupe toute la largeur de la colonne et le reste de sa hauteur. Ses onglets contiennent un couloir de vélocité pour chaque voix, puis les enveloppes de CC du pas et ses réglages modulés. Appuyez sur **+** pour ajouter un CC.

Choisissez **Éditer**, **Dessiner** ou **Effacer** pour travailler les points, et **Paliers** ou **Rampes** selon la façon dont la valeur évolue entre eux. **Grille** définit où s’aimantent les nouveaux points. Voir [Enveloppes de vélocité et de CC](/docs/envelopes).

![L’éditeur d’enveloppes avec une enveloppe de CC 74 qui monte en rampe sur les notes du pas.](/screenshots/envelope-editor.png)

## Fenêtres étroites {#narrow-windows}

Dans une fenêtre plus étroite, la disposition reste la même. Quand la rangée du séquenceur ou la bande d’une voix ouverte manque de place, ses commandes passent l’une après l’autre derrière le bouton **⋯** à son extrémité, les moins utilisées d’abord, plutôt que de se répartir sur plusieurs lignes.

## Sur téléphone {#phone}

En dessous de 768 px, les onglets sont **Grille** et **Pas**. La barre du haut garde un seul menu, avec les commandes Fichier et Édition, l’import et l’export des motifs, les Réglages et l’Aide, à côté du transport.

- **Grille** montre la grille et ses boutons d’action. Faites un appui long sur un pas pour son menu. Au-dessus de la grille, une ligne résume les réglages du séquenceur : taille, cadence, direction, boucle, gamme et transposition. Touchez-la pour ouvrir la feuille **Séquence**, qui contient tous les réglages de la rangée du séquenceur, avec les gammes trouvées dans les notes sous forme de puces sous la gamme.
- **Pas** montre l’éditeur de pas replié sur son en-tête, la voix ouverte en deux rangées de huit pastilles, les autres voix en petites pastilles, et le piano roll.
- Touchez une pastille pour l’allumer ou l’éteindre et ouvrir sa voix dessus. Faites un appui long sur une pastille pour ouvrir sa voix sans la basculer. Faites glisser un doigt sur les pastilles d’une voix pour les peindre toutes dans le sens de la première ; cela n’ouvre rien. Dans la voix ouverte, maintenez une pastille puis faites glisser le long de la rangée pour plutôt [sélectionner des pastilles](/docs/voices#select-dots).
- Touchez une note du piano roll pour faire clignoter la pastille qui la joue.
- Dès qu’une pastille est sélectionnée, la barre du bas la nomme. **Options** ouvre toutes les options de la pastille dans une feuille.
- La carte de la voix ouverte résume ses réglages à côté de son nom. Le bouton de réglages à côté de **Muet** et **Solo** les ouvre tous dans une feuille : cadence, motif, règle, vélocité, gate, transposition et ajustement à la gamme, canal MIDI et instrument.
- La baguette à côté ouvre les **Préréglages** de la voix dans une feuille : **Préréglage** ouvre la liste des rythmes nommés dans une feuille à part, et en choisir un règle les pastilles d’un coup. Dessous se trouvent les champs euclidiens, la cadence de la voix et les retouches. Voir [Préréglages de rythme](/docs/voices#rhythm-presets).

![Un téléphone : l’onglet Grille, l’onglet Pas avec la voix 1 ouverte en deux rangées de huit pastilles, et la feuille d’options de sa septième pastille.](/screenshots/phone.png)

## Transport et tempo {#transport}

**Lecture** démarre la séquence au pas sélectionné, ou au début de la plage de boucle quand ce pas est en dehors. **Pré-écoute** reste inactive tant que la séquence n’est pas arrêtée. **Enreg.** arme l’enregistrement de l’entrée MIDI, à partir du pas sélectionné. Réglez le tempo de **20 à 400 BPM** en le tapant, en faisant glisser verticalement ou avec les boutons moins et plus.

Si vous n’entendez ou n’enregistrez rien, lisez la note dans le coin inférieur gauche (elle passe en haut à gauche tant qu’elle masquerait le contrôle que vous utilisez ; Esc la ferme). Elle signale les routages manquants, les entrées manquantes, le chargement du synthé et un navigateur sans Web MIDI.

## Modifier les valeurs {#editing-values}

Les commandes numériques acceptent la saisie au clavier, les boutons moins et plus, et le glissement vertical. Un glissement lent fait de petits changements ; un glissement plus rapide parcourt une plus grande partie de la plage. Un glissement ne crée qu’une seule entrée d’annulation.

**Édition → Annuler** et **Rétablir** fonctionnent aussi pour les modifications de pas, les prises d’enregistrement et les imports MIDI.
