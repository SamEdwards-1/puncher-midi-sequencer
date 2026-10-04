---
title: Voix et motifs
group: Construire une séquence
description: Donnez aux mêmes notes quatre rythmes, registres et instruments différents.
order: 6
---

## Quatre voix indépendantes {#independent-voices}

Chaque voix a sa propre cadence, sa durée de note, sa règle de note, sa transposition, sa vélocité, son canal MIDI et son motif rythmique. Quand le synthé intégré est activé, elle a aussi un instrument.

Le séquenceur choisit l’accord en cours. À chaque pastille active de son motif, une voix choisit une note de cet accord selon sa **Règle**. Sans notes, elle se tait. Avec une seule note, toutes les règles choisissent cette note.

![Les quatre rangées de motifs restent visibles pendant que vous modifiez une voix. Faites un clic droit sur une pastille pour ses options.](/screenshots/voices.png)

## Choisir une règle de note {#note-rules}

| Règle | Choix de la note |
| --- | --- |
| N-ième | La voix 1 prend la note la plus grave, la voix 2 la suivante, et ainsi de suite. Se rabat sur la plus aiguë si besoin. |
| Plus grave / Plus aiguë | Toujours la note du bas ou celle du haut. |
| Montant / Descendant | Parcourt les notes dans l’ordre des hauteurs et repart du début une fois au bout. |
| Mont. / Desc., Desc. / Mont. | Fait des allers-retours entre les extrémités sans répéter la note du demi-tour. |
| Mont. / Desc. +, Desc. / Mont. + | Joue deux fois chaque note du demi-tour. |
| Montée / Descente | Avance de deux positions dans un sens, puis recule d’une, en bouclant. |
| Bords → centre / Centre → bords | Alterne des bords vers le centre, ou du centre vers l’extérieur. |
| Extrêmes | Alterne la note la plus grave et la plus aiguë. |
| Aléatoire | Tire au sort indépendamment à chaque fois ; les répétitions sont possibles. |
| Mélange | Joue chaque note une fois dans un ordre aléatoire, puis remélange. |
| Marche | Monte ou descend d’une position au hasard, en repartant vers l’intérieur à un bord. |
| Sans répétition | Choisit une hauteur différente de la précédente, s’il y en a une. |

## Modifier le motif {#pattern-dots}

Un motif compte de **1 à 16 pastilles**. Cliquez sur une pastille pour l’allumer ou l’éteindre. Faites un clic droit pour l’articulation, l’accent, la vélocité, le ratchet, la probabilité et la condition. Un ratchet répète la note à l’intérieur d’une pastille ; la probabilité et les [conditions](#dot-conditions) décident si elle joue.

Les pastilles affichent leurs réglages : les ratchets portent un chiffre, les pastilles à faible probabilité sont creuses, et les tenues ou les liaisons ont une queue. Cliquez sur le numéro d’une rangée pour sélectionner cette voix sans changer son rythme.

## Conditions des pastilles {#dot-conditions}

La **Condition** d’une pastille décide à quels passages elle joue. Un passage est une visite de la voix sur cette pastille : chaque pastille a donc un passage chaque fois que son motif boucle. Les conditions cycliques fonctionnent comme les trigs conditionnels des machines Elektron. Une pastille dont la condition n’est pas Toujours porte une petite marque dans son coin.

Une pastille ne joue que si sa condition et son tirage de **Probabilité** réussissent tous les deux.

| Condition | Type | Quand elle joue | Passages 1 à 8 |
| --- | --- | --- | --- |
| Toujours | Constante | À chaque passage. La pastille n’a aucune restriction de cycle. | ● ● ● ● ● ● ● ● |
| 2:2 | Deuxième sur deux | Muette au premier passage ; joue au deuxième de chaque série de deux (passages 2, 4, 6, 8…). | ○ ● ○ ● ○ ● ○ ● |
| 3:3 | Troisième sur trois | Muette aux passages 1 et 2 ; joue au troisième de chaque série de trois (passages 3, 6, 9, 12…). | ○ ○ ● ○ ○ ● ○ ○ |
| 4:4 | Quatrième sur quatre | Muette aux passages 1 à 3 ; joue au quatrième de chaque série de quatre (passages 4, 8, 12, 16…). | ○ ○ ○ ● ○ ○ ○ ● |
| 1x | Une fois oui, une fois non | Alterne : joue un passage, saute le suivant. | ● ○ ● ○ ● ○ ● ○ |
| 2x | Deux fois oui, une fois non | Joue deux passages d’affilée, puis saute le troisième. | ● ● ○ ● ● ○ ● ● |
| 3x | Trois fois oui, une fois non | Joue trois passages d’affilée, puis saute le quatrième. | ● ● ● ○ ● ● ● ○ |
| Précédent | Suit la pastille précédente | Ne joue que si la pastille précédente de la voix a joué. Si la précédente a échoué à son tirage de probabilité ou à sa condition, celle-ci reste muette. | Dépend de la pastille précédente |
| Non précédent | Inverse de Précédent | Ne joue que si la pastille précédente de la voix n’a pas joué. Utile pour des notes de repli et des réponses en alternance. | Dépend de la pastille précédente |

Précédent et Non précédent réagissent à la probabilité de la pastille qui les précède : les associer à une pastille de faible probabilité donne un motif qui varie à chaque boucle.

## Comprendre où commence un pas {#pattern-phase}

Par défaut, les motifs des voix continuent d’un pas du séquenceur à l’autre. Avec un pas d’une mesure et une voix à 1/8, le pas 1 utilise les pastilles 1 à 8 et le pas 2 les pastilles 9 à 16 d’un motif de seize pastilles. **Sync des voix** fait au contraire repartir les motifs à chaque pas.

Le piano roll et les couloirs de vélocité montrent les mêmes notes. Quand la séquence est arrêtée ou en pause, survolez une note dans le piano roll, ou sa sucette dans un couloir de vélocité, pour la mettre en évidence et faire rebondir une note de musique sur la pastille qui l’a jouée. Survolez une pastille pour faire passer ses notes au premier plan dans un couloir de vélocité, où les autres restent estompées.

## Voir les pastilles qu’atteint un pas {#pace-bands}

Derrière chaque rangée de motif, une **bande** détourée marque les pastilles que cette voix joue pendant que le séquenceur reste sur un pas. Sa longueur découle des deux cadences : la **Cadence** du séquenceur divisée par celle de la voix. Face à un pas de 1 mesure, une voix à 1/16 atteint 16 pastilles, une voix à 1/8 en atteint 8, une voix à 1/4 en atteint 4 et une voix à 1/2 en atteint 2. Une bande ne couvre jamais plus de pastilles que le motif n’en compte.

Quand la séquence est arrêtée, les bandes montrent le pas affiché dans l’éditeur. Pendant la lecture, elles suivent le pas qui sonne. Changez l’une ou l’autre cadence, et les bandes se redimensionnent aussitôt. Si le pas module la cadence ou la longueur de motif d’une voix, la bande montre la valeur modulée.

![Le pas 1 d’une séquence à 1 mesure. Des voix à la cadence 1/16, 1/8, 1/4 et 1/2 atteignent 16, 8, 4 et 2 pastilles.](/screenshots/pace-bands.png)

## Quand une bande déborde {#band-wraps}

Les motifs continuent d’un pas à l’autre : chaque bande commence donc là où le pas précédent s’est arrêté. Quand une bande dépasse la fin du motif, elle se divise en deux : une partie va jusqu’à la dernière pastille et le reste repart de la pastille 1. Les extrémités coupées sont carrées.

Ici, la voix 2 joue à la cadence 1/8 sur un motif de 12 pastilles. Le pas 1 atteint les pastilles 1 à 8 : le pas 2 joue donc les pastilles 9 à 12, puis 1 à 4. Avec **Sync des voix** activé, chaque pas repart de la pastille 1.

![Le pas 2 de la même séquence. La bande de la voix 2 se divise entre les pastilles 9 à 12 et 1 à 4 ; les voix 3 et 4 sont passées aux pastilles 5 à 8 et 3 à 4.](/screenshots/pace-bands-wrap.png)

## Repérer les voix qui jouent la même note {#collisions}

Quand deux voix ou plus font sonner la même touche au même moment, un **chevron** pointé vers le bas apparaît au-dessus de chaque pastille qui l’a jouée. Chaque collision a sa propre couleur : les chevrons d’une même couleur vont ensemble. Une voix qui refrappe sa propre touche ne crée pas de collision. Les chevrons décrivent le pas affiché dans l’éditeur.

Survolez une pastille marquée pour voir la touche et les autres voix dans son info-bulle. Les chevrons de ses collisions oscillent pendant le survol.

Cet exemple joue un seul accord, C4–E4–G4. La voix 1 utilise **Plus grave** à la cadence 1/8 : elle joue donc C4 sur chaque pastille. La voix 2 utilise **Montant** à la cadence 1/4. Sa première pastille joue C4 en même temps que les deux premières de la voix 1 (en rouge). Sa quatrième revient à C4 pendant que la voix 1 joue ses deux dernières (en jaune).

![Des chevrons rouges et jaunes marquent deux collisions sur C4 entre la voix 1 et la voix 2.](/screenshots/collision-dots.png)

## Les collisions dans le piano roll {#collisions-piano-roll}

Le piano roll sous l’éditeur de pas montre les mêmes collisions : des notes de voix différentes sur la même touche, qui se chevauchent dans le temps. Chaque note est dessinée dans la couleur de sa voix. Repliez le clavier sur les touches que joue la séquence pour les rapprocher.

Dans un couloir de vélocité, survolez une pastille pour faire passer ses notes au premier plan. Ici, survoler la première pastille de la voix 2 fait passer son C4 au-dessus des deux C4 de la voix 1 au début de la mesure. Sur le temps 3, le dernier C4 de la voix 2 chevauche de nouveau celui de la voix 1.

![Survoler la première pastille de la voix 2 fait passer son C4 au premier plan dans le piano roll, au-dessus des notes de la voix 1 sur la même touche.](/screenshots/collisions.png)

## Réutiliser un jeu de voix {#reuse-patterns}

Utilisez les flèches sous les rangées de motifs pour exporter ou importer un fichier `.midiseqpat.json`. Il contient les réglages et les motifs des quatre voix. L’import remplace les voix en une seule étape d’annulation et laisse intacts le séquenceur et ses pas.
