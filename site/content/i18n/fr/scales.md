---
title: Gammes et transposition
group: Construire une séquence
description: Choisissez un centre tonal et décidez du sort des notes qui en sortent.
order: 8
---

## Choisir une gamme {#choose-a-scale}

Réglez tonique et gamme dans la ligne du séquenceur au-dessus de la grille. La liste commence par quatre gammes au maximum correspondant aux notes stockées. Sur téléphone, la feuille **Séquence** les affiche en étiquettes sous la gamme, avec **Chromatique** pour aucune contrainte. La baguette choisit le meilleur résultat.

L’éditeur marque les notes hors gamme en rouge sans changer les notes saisies ; chaque voix les ajuste en jouant. Le clavier de l’éditeur d’enveloppes indique aussi les touches de la gamme.

Sur ordinateur, un second clavier sous le nom de la séquence, à gauche de la grille, éclaire toutes les classes de hauteur utilisées : la gamme propre à la séquence. Les notes hors de la gamme réglée sont rouges.

## Ajuster les notes à la gamme {#scale-fit}

Deux réglages agissent à des moments différents :
- **Ajustement d’enregistrement**, dans la ligne du séquenceur, agit seulement sur les notes entrantes pendant l’[enregistrement](/docs/recording#record-notes), jamais sur la lecture.
- **Ajustement à la gamme**, dans chaque voix, agit sur toute note jouée après la transposition de la voix et du séquenceur, même sans déplacement. Les notes saisies hors gamme sont donc ajustées aussi ; le piano roll montre le résultat.

| Ajustement | Résultat |
| --- | --- |
| Haut | Note de gamme la plus proche au-dessus. |
| Bas | Note de gamme la plus proche au-dessous. |
| Exclure | Ne joue pas la note hors gamme. |
| Ignorer | Joue la note inchangée. |

L’import MIDI a son propre réglage et prévisualise les notes touchées.

Importer une progression d’accords garde la gamme si elle contient toutes les notes, la remplace sinon par celle de la progression, et la retire si aucune gamme de la liste ne les contient, car une voix déformerait sinon l’accord.

## Transposer les voix ou la séquence {#transpose}

Chaque voix peut décaler ses notes grâce à son propre réglage **Transp.**, de **24 demi-tons** au plus dans un sens ou dans l’autre. La valeur **Transp.** du séquenceur s’applique aux nouvelles notes tant que l’action Transposer est maintenue ou verrouillée.

Le patch propose les gammes majeur, mineur, dorien, phrygien, lydien, mixolydien, mineur harmonique, pentatonique majeure, pentatonique mineure et blues mineur. L’import MIDI propose une bibliothèque de gammes plus large.
