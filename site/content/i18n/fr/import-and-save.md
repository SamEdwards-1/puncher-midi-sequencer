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

Choisissez **Fichier → Importer du MIDI…**. Sélectionnez les pistes et les CC, puis réglez le pas de départ et le nombre de notes par pas. Faites glisser la règle de l’aperçu pour zoomer ou faire défiler, ou servez-vous des boutons de zoom au-dessus des touches ; servez-vous des poignées de plage, ou des champs **Mesure de début** et **Mesure de fin** à côté de **Magnétisme**, pour sélectionner le passage à importer.

Les notes entrent dans les pas dans l’ordre où elles commencent. Les accords sont rangés du grave à l’aigu, et une touche n’est stockée qu’une fois par pas. La durée des notes ne détermine pas la façon dont joue la séquence obtenue : ce sont le séquenceur et les voix qui en décident.

![L’aperçu montre quelles notes entrent dans chaque pas et lesquelles dépassent de la grille.](/screenshots/import-midi.png)

## Filtrer et ajuster la matière {#filter-and-fit}

Choisissez les canaux, la plage de notes, la transposition, la vélocité minimale et les CC. Le filtre part de vos réglages d’entrée MIDI, mais les changements faits ici ne valent que pour cet import. Choisissez une gamme et Monter, Descendre, Exclure ou Ignorer pour les notes hors gamme.

Les notes grises sont écartées par le filtre. Les notes rouges ne tiendront pas dans la grille. **Boucler jusqu’à remplir la grille** répète le passage choisi. Vous pouvez aussi reprendre le tempo du fichier.

## Ce que remplace un import {#what-changes}

Les pas remplis perdent leur contenu précédent. Le nombre de notes choisi devient **Notes/pas**, et la gamme choisie devient celle du patch. La cadence du séquenceur ne change pas. Les CC deviennent des enveloppes en paliers.

Une seule annulation rétablit l’état d’avant l’import. Réglez les options d’import par défaut dans **Réglages → Import MIDI**.
