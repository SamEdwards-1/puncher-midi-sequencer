---
title: Modulation
group: Façonner le jeu
description: Servez-vous de l’enveloppe d’un pas pour changer des réglages des voix, du séquenceur ou des actions de jeu.
order: 10
---

## Relier une enveloppe à un réglage {#bind-a-setting}

Survolez l’étiquette d’un réglage et cliquez sur son **engrenage**. Choisissez un CC et la plage de valeurs qu’il doit couvrir, puis appuyez sur **Moduler**. PUNCHER propose un numéro de contrôleur MIDI inutilisé et sans fonction définie. Deux réglages ne peuvent pas partager un CC.

L’enveloppe s’ouvre sur le pas sélectionné, à la valeur actuelle du réglage. Dessinez un changement pour entendre la modulation. Son axe vertical montre les vraies valeurs du réglage, comme des cadences de notes ou des règles, au lieu des valeurs brutes de CC.

![La cadence de la voix 1 est pilotée par une enveloppe de CC, sur une plage allant de la croche à la triple croche.](/screenshots/modulation.png)

## Valeurs de base et valeurs de lecture {#base-values}

Un pas doté d’une enveloppe de CC liée pilote le réglage. Un pas sans enveloppe utilise la valeur enregistrée du champ. Pendant la lecture, le champ affiche la valeur de l’enveloppe, dans la couleur de l’enveloppe. Survolez ou modifiez le champ pour voir et changer sa valeur enregistrée.

Cliquez de nouveau sur l’engrenage pour changer l’assignation, retrouver les pas concernés ou retirer la liaison. Retirer une liaison conserve les enveloppes, en tant que CC ordinaires.

## Quand les changements prennent effet {#timing}

La durée d’un pas est fixée par la cadence du séquenceur au moment où le pas commence. Les voix suivent leurs enveloppes pendant qu’elles jouent. Taille, Direction et Boucle sont lues sur le pas sortant, à chaque transition. **Sync des voix** est lu au début de chaque pas : la valeur Inactif/Actif de son enveloppe au début du pas décide donc si les voix repartent à cet endroit. Les changements de Taille ou de Notes/pas conservent les pas et les notes stockés en dessous.

**Maintenir**, **Sync**, **Retourner** et **Transposer** acceptent aussi la modulation, depuis l’engrenage de leurs boutons d’action. Leurs enveloppes utilisent Inactif et Actif. Maintenir et Retourner sont lus à la fin du pas, Sync à l’entrée dans le pas, et Transposer à chaque note.

L’interrupteur **Activer** d’une voix a aussi un engrenage, avec Inactif et Actif : une enveloppe peut ainsi rendre une voix muette ou la faire entrer sur certains pas. Il est lu à chacune des pastilles de la voix. Muet et solo modifient la valeur enregistrée, que conservent les pas sans enveloppe.

Le **Canal** et l’**Instrument** d’une voix ont eux aussi des engrenages. Un canal modulé envoie les notes de la voix sur un autre canal MIDI au moment où elles démarrent. Un instrument modulé envoie au synthé intégré un changement de programme avant la note suivante de la voix chaque fois que l’instrument change, et revient à l’instrument de base sur les pas sans enveloppe. Les exports MIDI contiennent ces changements de programme.

La **Gamme** du séquenceur a deux engrenages, un sur la tonique et un sur la gamme, pour qu’une enveloppe puisse déplacer la tonalité, la gamme, ou les deux. La tonique seule garde la gamme du patch. Les patchs enregistrés avant cette séparation conservent la plage de noms de gammes de leur modulation de gamme.

Les petites icônes **Maintenir**, **Sync**, **Retourner** et **Transposer** de la barre de titre de la grille montrent au survol les mêmes engrenages que les boutons situés sous la grille.

## Moduler une pastille {#dot-options}

Cliquez sur une pastille, ou faites un clic droit dessus pour la laisser telle quelle, afin d’ouvrir ses options sous les pastilles de sa voix. **Articulation**, **Ratchet**, **Probabilité** et **Condition** ont chacun un engrenage, affiché quand vous pointez le contrôle, qui lie cette option de cette pastille, dans cette voix, à un CC qui lui est propre. Les options d’une pastille sont lues chaque fois que la voix l’atteint.

L’**Accent** et la **Vélocité** d’une pastille n’ont pas d’engrenage : réglez-les sur la pastille, ou dessinez-les dans l’[onglet Vélocité](/docs/envelopes#velocity) de la voix. Les patchs enregistrés avec une modulation de l’un ou de l’autre s’ouvrent sans elle, et leurs enveloppes restent des CC ordinaires.

Une modulation de pastille appartient à la place de la pastille dans le motif. Décaler, permuter ou insérer des pastilles ne la déplace pas.

## Moduler le rythme d’une voix {#rhythm}

Dans les [Préréglages](/docs/voices#rhythm-presets) d’une voix, **Préréglage**, **Frappes**, **Longueur**, **Rotation** et **Cadence** ont chacun un engrenage. Celui de Préréglage se trouve au bout de la ligne que vous pointez dans la liste, ou de la ligne allumée par les touches, et c’est le même engrenage sur chaque ligne. Il parcourt les préréglages dans l’ordre de la liste, comme la modulation d’un menu parcourt ses options, et finit par [les vôtres](/docs/voices#custom-presets), sous Personnalisés. Sa première valeur, **Tel que dessiné**, correspond aux pastilles propres de la voix. Une nouvelle modulation de Préréglage va de Tel que dessiné au dernier préréglage de la liste. Ses champs **De** et **À** proposent les préréglages que vous avez enregistrés, et un préréglage supprimé après que vous l’avez choisi joue les pastilles telles que dessinées. Frappes, Longueur et Rotation sont ceux du rythme euclidien, et leurs enveloppes s’appellent **Frappes euclidiennes**, **Longueur euclidienne** et **Rotation euclidienne**. La longueur euclidienne n’est pas le **Motif** de la voix : elle redessine les pastilles en plus de fixer combien jouent.

Les pastilles que vous dessinez restent celles de la voix. Un pas sans enveloppe les joue telles que dessinées, retouches manuelles comprises, tout comme un pas dont l’enveloppe tient la valeur que les pastilles ont déjà : le préréglage auquel elles correspondent, ou les frappes, la longueur et la rotation qu’elles représentent. Seule une valeur différente les modifie.

## Automatisation du motif {#pattern-automation}

Une enveloppe de Préréglage ne modifie que la partie du motif qu’elle recouvre. Chaque pastille lit l’enveloppe là où elle commence. Une pastille qui commence pendant que l’enveloppe tient un autre préréglage joue la pastille de ce préréglage au même endroit, les pastilles du préréglage étant répétées sur celles de la voix. Une pastille qui commence pendant qu’elle tient **Tel que dessiné**, ou celui auquel les pastilles correspondent déjà, joue comme vous l’avez dessinée. Ainsi, une enveloppe qui passe à Contretemps au milieu d’un pas ne change que les pastilles de la seconde moitié.

L’enveloppe s’étend sur un tour du motif de la voix à partir du début du pas : la longueur de son motif multipliée par sa cadence, au moment où le pas commence. Un pas plus long que cela joue le reste de ses pastilles à la valeur de départ de l’enveloppe : l’automatisation revient donc à son point de départ une fois que le motif a fait son tour.

L’automatisation du motif ne change que les pastilles. La longueur du **Motif**, la **Cadence** et la **Règle** de la voix restent les siennes, et chacune a son propre engrenage. Dans le panneau Préréglages, l’engrenage de Cadence est inactif tant que Préréglage est modulé ; servez-vous de l’engrenage de la Cadence dans la barre de la voix.

## Automatisation euclidienne {#euclidean-automation}

Frappes, Longueur et Rotation sont lues au début du pas et tiennent pendant tout le pas. Un pas dont les valeurs diffèrent allume et éteint les pastilles selon ce rythme euclidien, et chaque pastille garde ses autres options. Un pas qui pilote aussi la longueur du Motif de la voix a le dernier mot.

Le motif d’une voix est automatisé soit par Préréglage, soit par Frappes, Longueur et Rotation, pas par les deux. Tant que Préréglage est modulé, les engrenages de Frappes, Longueur et Rotation sont inactifs, et tant que l’un de ces trois est modulé, celui de Préréglage est inactif. Le panneau en donne la raison sous la liste. Un patch enregistré avant cette règle qui modulait les deux conserve la modulation de Préréglage ; les autres disparaissent, et leurs enveloppes restent des CC ordinaires.

Pendant la lecture, le panneau montre le préréglage et les valeurs du pas dans la couleur de l’enveloppe. Les pastilles de la carte restent celles que vous avez dessinées.

## Envoyer les CC de modulation {#external-ccs}

Les enveloppes de modulation envoient aussi leurs messages de CC MIDI, sauf si **Réglages → MIDI → Envoyer les CC de modulation** est désactivé. Désactivez-le quand le contrôleur risquerait de modifier involontairement un instrument externe. L’export MIDI a son propre choix **CC de modulation**.
