---
title: Se repérer
group: Pour commencer
description: Le séquenceur trace le parcours. La grille contient les notes. Les voix en font une interprétation.
order: 3
---

## La fenêtre {#the-window}

Une seule colonne empile les réglages du **séquenceur**, la **grille**, l’**éditeur de pas**, les **pistes de motifs** avec les réglages de la voix ouverte dans sa carte, puis le **piano roll**. En haut se trouvent Fichier, Édition, les réglages, le transport et le tempo.

La colonne défile ensemble : la ligne du séquenceur disparaît d’abord, la grille reste en haut et rétrécit, et le piano roll grandit jusqu’au bas de la fenêtre.

![Les zones principales de PUNCHER : séquenceur, grille et éditeur, pistes et piano roll, et voix. Ouvrez une image pour l’agrandir.](/screenshots/midiseq.png)

## L’éditeur de pas {#step-editor}

Sous la grille, son en-tête montre le numéro, la gamme, la cadence et les notes du pas, avec **Copier**, **Coller**, **Effacer** et son état. Le chevron à gauche le replie sur l’en-tête pour libérer les pistes et le roll. Ouvert, il liste les notes et le [saut](/docs/jumps). Voir [Les pas et la grille](/docs/steps#notes).

## Réglages des voix {#voice-settings}

**Activer** est l’interrupteur enregistré au début des outils du motif, au-dessus des points. Son engrenage relie l’automation CC, lue à chaque point.

Les préréglages sont groupés avec la longueur du motif, la cadence, la règle et la vélocité. Les deux barres restent sur une ligne. Quand la carte rétrécit, les commandes passent progressivement dans **⋯** : les éditions de points, puis condition, probabilité, répétitions, vélocité, accent et articulation. L’image utilise les préréglages Croches pointées, Noires legato, Habanera et Soutenu pour montrer les liaisons et les tenues.

[Activation et Solo](/docs/voices#enable-and-solo) · [Presets](/docs/voices#rhythm-presets) · [Patterns](/docs/voices)

![La voix sélectionnée s’ouvre en carte, avec ses réglages au-dessus des pastilles numérotées.](/screenshots/voice-tabs.png)

## Les pastilles des motifs {#pattern-dots}

Sous l’éditeur, quatre pistes partagent seize colonnes. Une pastille colorée joue, une grise se tait ; les pastilles estompées dépassent la longueur du motif. Cliquez ou touchez une pastille pour la sélectionner et ouvrir sa voix sans changer le rythme. Cliquez ou touchez de nouveau la pastille sélectionnée pour l’activer ou la désactiver. Le clic droit ou l’appui long sélectionne sans basculer. Une bande marque les [pastilles atteintes](/docs/voices#pace-bands) et des icônes de lien en bas à droite des pastilles les [collisions](/docs/voices#collisions).

Cliquez sur le numéro ou l’instrument pour ouvrir ou fermer la carte. **Muet** et **Solo** servent à l’écoute temporaire. L’interrupteur automatisable **Activer** commence les outils au-dessus des points ; les préréglages sont groupés avec la longueur, la cadence, la règle et la vélocité. Les flèches **Motifs** importent et exportent les quatre voix. Voir [Activer et Solo](/docs/voices#enable-and-solo) et [Modifier le motif](/docs/voices#pattern-dots).

![Quatre pistes avec numéro, instrument, Muet et Solo au début.](/screenshots/pattern-dots.png)

## L’éditeur d’enveloppes {#envelope-editor}

Sous les pistes, il montre les notes jouées sur le pas dans un piano roll qui occupe toute la largeur et la hauteur restante. Les onglets contiennent les vélocités des voix puis les CC et réglages modulés du pas. **+** ajoute un CC.

Choisissez **Modifier**, **Dessiner**, **Gommer**, puis **Paliers** ou **Rampes** pour les transitions. **Grille** règle le magnétisme. Voir [Vélocité et enveloppes CC](/docs/envelopes).

![Une rampe CC 74 au-dessus des notes du pas.](/screenshots/envelope-editor.png)

## Fenêtres étroites {#narrow-windows}

La disposition reste identique. Quand la ligne du séquenceur ou la bande d’une voix manque de place, les commandes passent une à une dans **⋯**, les moins utilisées d’abord, au lieu de s’étaler sur plusieurs lignes.

## Sur téléphone {#phone}

Sous 768 px, les onglets sont **Grille** et **Pas**. Un seul menu réunit Fichier, Édition, import et export de motifs, Réglages et Aide, à côté du transport.

- **Grille** montre la grille et les actions. Un appui long ouvre le menu d’un pas. La ligne au-dessus résume taille, cadence, direction, boucle, gamme et transposition ; touchez-la pour la feuille **Séquence**, avec tous les réglages et les gammes trouvées en étiquettes.
- **Pas** montre l’éditeur replié, la voix ouverte en deux rangées de huit pastilles, les autres en petites pastilles et le piano roll.
- Cliquez ou touchez une pastille pour la sélectionner et ouvrir sa voix sans changer le rythme. Cliquez ou touchez de nouveau la pastille sélectionnée pour l’activer ou la désactiver. Le clic droit ou l’appui long sélectionne sans basculer. Balayez pour peindre toutes les pastilles comme la première, sans ouvrir. Dans une voix ouverte, maintenez puis balayez pour [sélectionner](/docs/voices#select-dots).
- Touchez une note du roll pour faire clignoter sa pastille.
- La barre du bas nomme la pastille choisie ; **Options** ouvre toutes ses options.
- La carte résume les réglages près du nom. Le bouton à côté de **Activer** et **Solo** ouvre cadence, motif, règle, vélocité, gate, transposition, ajustement, canal et instrument.
- La baguette ouvre les **Préréglages**. **Préréglage** ouvre une seconde feuille de rythmes ; choisir applique immédiatement. Puis viennent réglages euclidiens, cadence et transformations. Voir [Préréglages rythmiques](/docs/voices#rhythm-presets).

![L’onglet Pas sur téléphone, avec la voix 1 ouverte, deux rangées de pastilles et le piano roll dessous.](/screenshots/phone.png)

## Transport et tempo {#transport}

**Lecture** démarre au pas sélectionné, ou au début de la boucle s’il est hors de celle-ci. **Pré-écoute** reste désactivée tant que la séquence n’est pas arrêtée. **Enregistrement** arme l’entrée MIDI à partir du pas sélectionné. Réglez le tempo de **20 à 400 BPM** au clavier, par glissement vertical ou avec moins et plus.

Cliquez sur **4/4** à côté du tempo pour changer de mesure ou ajouter un changement à une mesure précise. Le compteur indique la mesure, le temps et la double croche. **1.2.1** marque le début du deuxième temps de la première mesure.

En cas de silence ou d’enregistrement impossible, lisez le message en bas à gauche. Il passe en haut à gauche pour ne pas cacher la commande survolée ; Échap le ferme. Il signale les routages ou entrées manquants, le chargement du synthé et l’absence de Web MIDI.

## Modifier les valeurs {#editing-values}

Les commandes numériques acceptent la saisie au clavier, les boutons moins et plus, et le glissement vertical. Un glissement lent fait de petits changements ; un glissement plus rapide parcourt une plus grande partie de la plage. Un glissement ne crée qu’une seule entrée d’annulation.

**Édition → Annuler** et **Rétablir** fonctionnent aussi pour les modifications de pas, les prises d’enregistrement et les imports MIDI.
