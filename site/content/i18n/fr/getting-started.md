---
title: Votre première séquence
group: Pour commencer
description: Choisissez un son, saisissez un accord et laissez quatre voix le jouer chacune à sa façon.
order: 2
---

## Avant de commencer {#before-you-start}

Ouvrez PUNCHER dans un navigateur qui [prend en charge Web MIDI](/docs/introduction#browser-support), comme Chrome, Edge, Opera ou Firefox. Vous pouvez utiliser le synthé intégré sans clavier MIDI ni instrument externe. La première fois que vous l’activez, l’application télécharge une SoundFont et la conserve dans votre navigateur.

PUNCHER a deux horloges à garder en tête : le séquenceur passe d’un **pas** à l’autre, tandis que chaque **voix** joue les notes du pas en cours à sa propre cadence. Un pas peut contenir jusqu’à quatre notes. Ces notes sont la matière ; les voix décident de la façon de les jouer.

## 1. Choisir un son {#choose-a-sound}

Ouvrez **Réglages → MIDI** et cochez **Synthé intégré** sous Sorties. Attendez la fin du chargement de la SoundFont. Cliquez sur **1** au début du couloir de la voix 1 pour ouvrir sa carte, puis choisissez un **Instrument** dans la bande qui la surmonte.

Si vous préférez envoyer du MIDI vers un DAW ou du matériel, suivez [Connecter le MIDI](/docs/midi).

![Activez le synthé intégré pour entendre la séquence directement dans votre navigateur.](/screenshots/settings-midi.png)

## 2. Saisir un accord {#enter-a-chord}

Choisissez **Fichier → Nouveau** pour un patch vide, puis cliquez sur le **pas 1** dans la grille. Dans l’éditeur de pas, utilisez **+ Ajouter une note** pour ajouter trois notes, puis réglez-les sur **C3**, **E3** et **G3**. Vous pouvez taper les noms de notes dans les champs.

Réglez la **Taille** du séquenceur sur **4**, sa **Cadence** sur **1 mesure** et sa **Boucle** sur **Enregistrée**. La boucle enregistrée s’arrête au dernier pas qui contient des notes, des CC ou un silence. Avec seulement le pas 1 rempli, cet accord se répète.

![L’éditeur de pas liste les notes du pas sélectionné. Cet exemple montre un accord de quatre notes et une règle de saut.](/screenshots/step-editor.png)

## 3. Lui donner un rythme {#give-it-a-rhythm}

Dans **Voix 1**, activez **Activer**, réglez **Cadence** sur **1/8** et **Règle** sur **Montant**. Allumez quelques pastilles dans son couloir de motif, sous l’éditeur de pas. Désactivez les autres voix pour l’instant, afin de bien entendre celle-ci.

Appuyez sur **Lecture**. La voix parcourt C, E et G à mesure qu’arrivent ses pastilles actives. Cliquez sur une pastille pour la rendre muette ; cliquez de nouveau pour faire revenir la note. Changez la cadence de la voix pendant la lecture pour entendre le motif accélérer ou ralentir.

## 4. Ajouter une deuxième voix {#add-a-second-voice}

Activez la **Voix 2**. Choisissez **Plus grave**, réglez sa cadence sur **1/4** (une noire) et baissez sa hauteur avec la commande **Transp.** de la voix. Donnez-lui un autre instrument et un motif clairsemé.

La voix 1 joue maintenant un arpège tandis que la voix 2 revient sur la note la plus grave. Toutes deux lisent le même pas. Ajoutez des notes aux pas 2 à 4 pour entendre les voix suivre une progression d’accords.

## 5. Enregistrer votre patch {#save-your-patch}

Choisissez **Fichier → Enregistrer** pour écrire un patch `.midiseq.json`. Il conserve les pas, les réglages des voix, les motifs et la modulation. Passez par [Exporter en MIDI ou en audio](/docs/export) quand vous voulez une interprétation à reprendre dans une autre application.

Le navigateur garde aussi une copie de travail, mais un patch enregistré est la copie que vous pouvez conserver, déplacer et rouvrir.
