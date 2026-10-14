---
title: Patchs et import MIDI
group: Fichiers et enregistrement
description: Gardez un patch modifiable ou servez-vous d’un fichier MIDI existant comme matière pour une séquence.
order: 13
---

## Enregistrer un patch modifiable {#patch-files}

**Fichier → Enregistrer** écrit un fichier `.midiseq.json`. Dans Chrome et Edge, l’enregistrement peut réécrire le fichier que vous avez ouvert ; les autres navigateurs téléchargent une copie. **Enregistrer sous** crée un fichier distinct.

Le navigateur garde une copie de travail toutes les dix secondes. Nouveau, Ouvrir et la fermeture de l’onglet vous avertissent en cas de modifications non enregistrées. Enregistrez un fichier de patch pour tout ce que vous voulez garder en dehors de ce navigateur.

## Importer du MIDI dans les pas {#import-midi}

Choisissez **Fichier → Importer du MIDI…**. Sélectionnez les pistes et CC, le pas de départ et le nombre de notes par pas. Faites glisser la règle de prévisualisation pour zoomer ou défiler, ou utilisez les boutons de zoom au-dessus des touches. Les poignées de plage, ou les champs **Mesure de début** et **Mesure de fin** à côté de **Magnétisme**, délimitent le passage.

Les notes entrent par ordre de début. Les accords sont triés du grave à l’aigu ; une touche n’est stockée qu’une fois par pas. La longueur des notes ne détermine pas la lecture : le séquenceur et les voix le font.

![Le dialogue d’import MIDI prévisualise les pistes et la plage choisies.](/screenshots/import-midi.png)

## Filtrer et ajuster la matière {#filter-and-fit}

Choisissez les canaux, la plage de notes, la transposition, la vélocité minimale et les CC. Le filtre part de vos réglages d’entrée MIDI, mais les changements faits ici ne valent que pour cet import. Choisissez une gamme et Monter, Descendre, Exclure ou Ignorer pour les notes hors gamme.

Les notes grises sont écartées par le filtre. Les notes rouges ne tiendront pas dans la grille. **Boucler jusqu’à remplir la grille** répète le passage choisi. Vous pouvez aussi reprendre le tempo du fichier.

## Ce que remplace un import {#what-changes}

Les pas remplis remplacent leur contenu précédent. Le nombre choisi devient **Notes par pas**, et la gamme choisie devient celle du patch. La cadence du séquenceur reste inchangée. Les CC deviennent des enveloppes en paliers.

Une annulation restaure l’état précédent. Réglez les options par défaut dans **Réglages → Import MIDI**.
