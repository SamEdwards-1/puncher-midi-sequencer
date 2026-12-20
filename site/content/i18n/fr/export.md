---
title: Exporter en MIDI ou en audio
group: Fichiers et enregistrement
description: Emportez une interprétation dans votre DAW, exportez un seul pas ou faites le rendu d’un fichier audio fini.
order: 14
---

## Exporter la séquence en MIDI {#export-midi}

Choisissez **Fichier → Exporter en MIDI…**. Sélectionnez les voix et les CC, choisissez des pistes séparées ou une seule piste, et réglez le nombre de passages. L’aperçu indique la durée en pas, en mesures et en temps.

Chaque voix garde son canal MIDI et son réglage d’instrument. Avec des pistes séparées, chaque voix a sa propre piste et les CC en ont une autre. L’export est calculé en silence, sans envoyer de notes à vos sorties.

![Choisissez les voix, les contrôleurs, la disposition des pistes et le nombre de passages.](/screenshots/export-midi.png)

## Exporter un pas {#export-a-step}

**Fichier → Exporter le pas en MIDI…**, ou **Exporter le pas en MIDI** dans le menu d’un pas, exporte le pas sélectionné sur la durée d’un pas, tel que la séquence l’atteint la première fois, CC compris. Ses réglages sont partagés avec l’export de la séquence et avec **Réglages → Export MIDI**.

Dans Chrome ou Edge, vous pouvez aussi faire glisser un pas de la grille sur le bureau, dans un dossier ou dans une application qui accepte les fichiers MIDI. Ce glisser-déposer utilise les mêmes réglages d’export.

## Faire un rendu audio {#render-audio}

Choisissez **Fichier → Rendu audio…** pour obtenir un WAV ou un MP3 rendu avec la SoundFont sélectionnée dans **Réglages → SoundFont**. Le rendu passe par le synthé intégré, même quand la lecture en direct est routée ailleurs.

Choisissez 44,1 kHz ou 48 kHz, stéréo ou mono, et le nombre de passages. Le WAV accepte 16 bits, 24 bits ou 32 bits flottant ; le MP3 de 128 à 320 kbps. Ajoutez jusqu’à dix secondes de queue pour les relâchements et la réverbération. **Normaliser** amène le moment le plus fort à −1 dB.

Appuyez sur **Lancer le rendu**, choisissez une destination et attendez la fin du chargement, du rendu et de l’encodage. **Annuler** arrête le rendu.

![Les réglages du rendu audio, dont la queue de relâchement et la normalisation.](/screenshots/render-audio.png)

## Chaque export est une nouvelle interprétation {#randomness}

Les règles aléatoires et les décisions laissées au hasard sont réévaluées à chaque export ou rendu. Deux exports du même patch peuvent différer. Gardez un export MIDI ou audio quand vous voulez conserver un résultat précis ; gardez le patch quand vous voulez continuer à en modifier les règles.
