---
title: Gammes et transposition
group: Construire une séquence
description: Choisissez un centre tonal et décidez du sort des notes qui en sortent.
order: 8
---

## Choisir une gamme {#choose-a-scale}

Réglez la tonique et la gamme dans la rangée du séquenceur, au-dessus de la grille. La liste des gammes commence par jusqu’à quatre gammes qui conviennent aux notes des pas. Sur téléphone, la feuille **Séquence** les présente sous forme d’étiquettes sous la gamme, plus **Chromatique** pour n’imposer aucune gamme. La baguette magique sélectionne la meilleure correspondance.

L’éditeur de pas marque en rouge les notes hors de la gamme, mais ne modifie pas les notes saisies à la main ; chaque voix les ajuste en jouant. Le clavier de l’éditeur d’enveloppes marque aussi les touches de la gamme.

Sur ordinateur, un second clavier sous le nom de la séquence, à gauche de la grille, allume toutes les classes de hauteur utilisées par les pas : la gamme propre à la séquence. Celles de ces notes qui sortent de la gamme réglée sont allumées en rouge.

## Ajuster les notes à la gamme {#scale-fit}

Deux réglages d’ajustement décident du sort des notes hors de la gamme, à des moments différents :

- **Ajust. enreg.** (la rangée du séquenceur) — ne s’applique qu’aux notes qui arrivent pendant que vous [enregistrez](/docs/recording#record-notes). Il ne change jamais la lecture.
- **Ajustement** (chaque voix) — s’applique à chaque note que joue la voix, après la **Transp.** propre à la voix et celle du séquenceur. Il s’applique même quand aucune des deux ne déplace la note : les pas saisis à la main avec des notes hors de la gamme sont donc ajustés eux aussi. Le piano roll montre les notes telles que les voix les ajustent.

| Ajustement | Résultat |
| --- | --- |
| Monter | Passe à la note de la gamme la plus proche au-dessus. |
| Descendre | Passe à la note de la gamme la plus proche en dessous. |
| Exclure | Ne joue pas la note hors gamme. |
| Ignorer | Joue la note telle quelle. |

L’import MIDI a son propre choix d’ajustement et prévisualise les notes concernées avant que vous l’appliquiez.

## Transposer les voix ou la séquence {#transpose}

Chaque voix peut décaler ses notes grâce à son propre réglage **Transp.**, de **24 demi-tons** au plus dans un sens ou dans l’autre. La valeur **Transp.** du séquenceur s’applique aux nouvelles notes tant que l’action Transposer est maintenue ou verrouillée.

Le patch propose les gammes majeur, mineur, dorien, phrygien, lydien, mixolydien, mineur harmonique, pentatonique majeure, pentatonique mineure et blues mineur. L’import MIDI propose une bibliothèque de gammes plus large.
