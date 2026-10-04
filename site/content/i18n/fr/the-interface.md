---
title: Se repérer
group: Pour commencer
description: Le séquenceur trace le parcours. La grille contient les notes. Les voix en font une interprétation.
order: 3
---

## La fenêtre {#the-window}

Le panneau **Séquenceur** est à gauche, la **grille et l’éditeur de pas** au centre, et les **Voix** à droite. La barre du haut contient les menus Fichier et Édition, les réglages, le transport et le tempo.

![Les trois zones principales de PUNCHER : séquenceur, pas et voix. Ouvrez n’importe quelle capture pour la voir de plus près.](/screenshots/midiseq.png)

## Onglets des voix {#voice-tabs}

Le panneau **Voix** a un onglet pour chacune des quatre voix, marqué de la couleur de la voix. Sélectionnez un onglet pour modifier cette voix : si elle joue, sa cadence, sa durée de note et sa règle, sa transposition et son ajustement à la gamme, sa vélocité et son canal MIDI, son instrument, et le nombre de pastilles de son motif. Voir [Voix et motifs](/docs/voices).

![Chaque voix a son onglet. Les réglages de la voix sélectionnée remplissent le panneau sous les onglets.](/screenshots/voice-tabs.png)

## Pastilles du motif {#pattern-dots}

Sous les réglages des voix, chaque voix a une rangée de **pastilles de motif** : son rythme. Une pastille colorée joue une note et une pastille grise est muette. Les pastilles estompées se trouvent au-delà de la fin d’un motif plus court. Cliquez sur une pastille pour l’allumer ou l’éteindre, et faites un clic droit dessus pour des options comme le ratchet, la probabilité et la [condition](/docs/voices#dot-conditions). Une bande marque les pastilles que le pas atteint ([bandes de cadence](/docs/voices#pace-bands)), et des chevrons signalent les voix qui jouent la même note en même temps ([collisions](/docs/voices#collisions)).

Sous chaque rangée, **Muet** coupe cette voix et **Solo** la fait jouer seule. Cliquez sur le numéro d’une rangée pour sélectionner cette voix. Les flèches du bas exportent et importent les motifs des quatre voix. Voir [Modifier le motif](/docs/voices#pattern-dots).

![Quatre rangées de motifs, une par voix, avec Muet et Solo sous chacune.](/screenshots/pattern-dots.png)

## Éditeur d’enveloppes {#envelope-editor}

Sous l’éditeur de pas, **Vélocité et CC** montre le pas sélectionné sous forme de piano roll des notes que jouent les voix. Ses onglets contiennent un couloir de vélocité pour chaque voix, puis les enveloppes de CC du pas et ses réglages modulés. Appuyez sur **+** pour ajouter un CC.

Choisissez **Éditer**, **Dessiner** ou **Effacer** pour travailler les points, et **Paliers** ou **Rampes** selon la façon dont la valeur évolue entre eux. **Grille** définit où s’aimantent les nouveaux points. Voir [Enveloppes de vélocité et de CC](/docs/envelopes).

![L’éditeur d’enveloppes avec une enveloppe de CC 74 qui monte en rampe sur les notes du pas.](/screenshots/envelope-editor.png)

## Transport et tempo {#transport}

**Pré-écoute** reste inactive tant que la séquence n’est pas arrêtée. **Enreg.** arme l’enregistrement de l’entrée MIDI. Réglez le tempo de **20 à 400 BPM** en le tapant, en faisant glisser verticalement ou avec les boutons moins et plus.

Si vous n’entendez ou n’enregistrez rien, lisez la note dans le coin inférieur gauche. Elle signale les routages manquants, les entrées manquantes, le chargement du synthé et un navigateur sans Web MIDI.

## Modifier les valeurs {#editing-values}

Les commandes numériques acceptent la saisie au clavier, les boutons moins et plus, et le glissement vertical. Un glissement lent fait de petits changements ; un glissement plus rapide parcourt une plus grande partie de la plage. Un glissement ne crée qu’une seule entrée d’annulation.

**Édition → Annuler** et **Rétablir** fonctionnent aussi pour les modifications de pas, les prises d’enregistrement et les imports MIDI.
