---
title: Voix et motifs
group: Construire une séquence
description: Donnez aux mêmes notes quatre rythmes, registres et instruments différents.
order: 6
---

## Quatre voix indépendantes {#independent-voices}

Chaque voix a sa propre cadence, son **Gate** (la durée de chaque note, en proportion de sa cadence), sa règle de note, sa transposition, son [ajustement à la gamme](/docs/scales#scale-fit), sa vélocité, son canal MIDI et son motif rythmique. Quand le synthé intégré est activé, elle a aussi un instrument. Le bouton en forme de lien à côté d’**Instrument** synchronise les voix : activé, chaque voix prend l’instrument de la voix sélectionnée, et en changer un les change tous.

Le séquenceur choisit l’accord en cours. À chaque pastille active de son motif, une voix choisit une note de cet accord selon sa **Règle**. Sans notes, elle se tait. Avec une seule note, toutes les règles choisissent cette note.

![La voix 4 ouverte sur sa quatrième pastille, une liaison sur 3:3, avec les options de la pastille sous ses pastilles. Les autres voix restent visibles en petites pastilles.](/screenshots/voices.png)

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

Un motif compte de **1 à 16 pastilles**. Cliquez sur une pastille pour l’allumer ou l’éteindre et ouvrir sa voix dessus. Faites un clic droit dessus, ou un appui long sur un écran tactile, pour ouvrir sa voix sans la basculer. Dans les deux cas, le couloir se déploie en carte : les réglages de la voix dans une bande en haut, le nombre de pastilles de son motif à côté de ses pastilles numérotées, et les options de la pastille dans une bande dessous — actif ou non, articulation, accent, vélocité, ratchet, probabilité et condition. Copier, coller, décaler, permuter, insérer et réinitialiser sont des boutons à l’extrémité droite de la bande, ou derrière le bouton **⋯** quand la bande est trop étroite pour tous les afficher. Pointez une option autre que l’accent ou la vélocité pour afficher son engrenage, qui permet à un CC de [la moduler](/docs/modulation#dot-options) ; tous les réglages de la voix sauf la vélocité en ont un aussi, celui de Muet servant à décider si la voix joue. Un ratchet répète la note à l’intérieur d’une pastille ; la probabilité et les [conditions](#dot-conditions) décident si elle joue.

Pendant qu’une voix est ouverte, cliquez ou faites un clic droit sur une autre de ses pastilles, ou servez-vous des flèches, de Home et de End, pour modifier une autre pastille. Le bouton de fermeture au coin de la carte, ou Esc, la ferme. Les autres voix restent petites et montrent chaque modification au fur et à mesure. Dans le piano roll, les notes de la pastille sélectionnée sont cerclées, et la première porte l’étiquette de la pastille, de sa note et de sa vélocité.

Sur téléphone, touchez une pastille pour l’allumer ou l’éteindre et ouvrir sa voix dessus, ou faites un appui long pour ouvrir sa voix sans la basculer. **Options** dans la barre du bas ouvre les options de la pastille dans une feuille. Voir [Sur téléphone](/docs/the-interface#phone).

Les pastilles affichent leurs réglages : un ratchet découpe une pastille en ses frappes, une probabilité inférieure à 100 % en remplit cette proportion, un accent la grossit ou la rétrécit, une condition marque son coin, et une tenue ou une liaison la relie à la pastille suivante. Une **tenue** remplit tout le pas de la pastille, sans tenir compte du Gate de la voix, et lâche pile à la fin, si bien que la pastille suivante frappe de nouveau. Une **liaison** retient le note-off : vers la même note, elle sonne comme une seule note continue, et vers une autre, la note suivante démarre avant que la première ne lâche, si bien qu’un synthé avec glissando glisse de l’une à l’autre. Dans le piano roll de l’éditeur d’enveloppes, une note tenue se termine par un arrêt net et une note liée porte une liaison vers la note qu’elle rejoint. Cliquez sur le numéro ou l’instrument d’un couloir pour sélectionner cette voix et l’ouvrir, ou de nouveau pour la fermer, sans changer son rythme.

## Préréglages de rythme {#rhythm-presets}

La **baguette magique** au début de la bande d’une voix ouverte, avant **Motif**, ouvre ses **Préréglages** : des rythmes nommés pour partir d’une base, et des moyens de remodeler les pastilles qu’elle a. Le panneau est accroché sous la carte, pour que les pastilles restent visibles pendant qu’il les modifie ; quand il ne tient pas en dessous et qu’il y a plus de place au-dessus, il s’ouvre au-dessus. Esc ou un clic à l’extérieur le ferme, sauf sur les pastilles de la voix ou sur le fond vide de sa carte, pour que vous puissiez [en sélectionner quelques-unes](#select-dots) panneau ouvert. Chaque modification qu’il fait s’annule en une seule étape.

En haut, **Préréglage** nomme le rythme que forment les pastilles, ou indique **Personnalisé** quand elles n’en forment aucun. La liste dessous contient les préréglages intégrés en deux sections : **Percussions**, avec Batterie, Clave et latin, Polymétries et Variations, et **Mélodie**, avec Pulsations et Phrases, puis [vos propres préréglages](#custom-presets) sous **Personnalisés**. Chaque préréglage montre ses pastilles, sa cadence, et sa règle s’il en a une. Pointez un préréglage, ou rejoignez-le avec les flèches, pour l’essayer sur les pastilles de la carte, dessinées en pointillés avec la bande que sa cadence atteindrait. Éloignez-vous et les pastilles de la voix reviennent. Cliquez dessus, ou appuyez sur Entrée, pour le choisir : cela règle les pastilles, la longueur du motif, la cadence, et la règle si le préréglage en a une. Le [tableau plus bas](#preset-table) liste les préréglages intégrés.

Le préréglage que vous pointez, ou que vous rejoignez avec les touches, affiche un engrenage au bout de sa ligne. Il ouvre la [modulation de Préréglage](/docs/modulation#pattern-automation) de la voix, la même depuis chaque ligne, pour que vous puissiez automatiser le motif d’où que vous soyez dans la liste. Au clavier, appuyez sur Tab depuis la liste pour atteindre l’engrenage du préréglage allumé.

Sur téléphone, la baguette à côté du bouton de réglages de la voix ouverte ouvre les préréglages dans une feuille. **Préréglage** ouvre la liste dans une feuille à part, et y choisir un préréglage règle aussitôt les pastilles. Dans cette liste, l’engrenage reste sur la ligne du préréglage coché, et le champ Préréglage garde aussi le sien. Voir [Sur téléphone](/docs/the-interface#phone).

## Vos propres préréglages {#custom-presets}

**Enregistrer le motif actuel comme préréglage**, à l’extrémité droite de la ligne de **Frappes**, **Longueur** et **Rotation**, enregistre le rythme de la voix comme un préréglage à vous : ses pastilles exactement telles que vous les avez dessinées, avec les options de chaque pastille, autant que le motif en compte, et sa cadence. Nommez-le dans le champ qui s’ouvre sous cette ligne et appuyez sur **Enregistrer** ou sur Entrée ; Esc ou **Annuler** l’abandonne. Il se place à la fin de la liste sous **Personnalisés**, coché, puisque les pastilles sont désormais ce préréglage, et fonctionne dès lors comme un préréglage intégré : essayez-le, choisissez-le pour n’importe quelle voix ou pour des [pastilles sélectionnées](#select-dots), ou prenez-le comme valeur d’une [modulation de Préréglage](/docs/modulation#pattern-automation). Un préréglage à vous ne garde aucune règle : le choisir laisse donc la règle de la voix telle qu’elle est.

Chacun a un bouton **supprimer** au bout de sa ligne, affiché avec son engrenage. Supprimer s’annule en une seule étape, comme enregistrer. Un patch contient jusqu’à 16 préréglages à vous ; pour en enregistrer un autre, supprimez-en un d’abord.

Vos préréglages appartiennent au patch. Ils sont enregistrés dans son fichier et reviennent avec lui : un fichier dont les enveloppes en nomment un joue donc de la même façon où qu’on l’ouvre. Un nouveau patch démarre sans aucun. Une modulation de Préréglage qui nomme un préréglage que vous supprimez ensuite joue à cet endroit les pastilles telles que dessinées ; un préréglage enregistré plus tard prend la prochaine place libre de la liste, non celle du supprimé, jusqu’à ce que les 16 aient été utilisées.

## Sélectionner des pastilles {#select-dots}

Pour ne modifier qu’une partie du motif, sélectionnez d’abord quelques pastilles d’une voix. **Faites glisser** la souris sur elles, comme sur des pas dans la grille. Le cadre peut partir de n’importe où dans le panneau Motifs sauf sur une commande : sur une pastille, dans l’espace à côté d’un motif court, sur le fond vide d’une carte ouverte, ou entre les couloirs. Il sélectionne les pastilles qu’il atteint le long de la rangée, jusqu’à la fin du motif, dans une seule voix : le couloir où il a commencé ou, s’il a commencé hors d’un couloir, la voix ouverte s’il l’atteint, sinon la voix dont la rangée qu’il atteint est la plus proche de son point de départ. Dès que le cadre démarre, la pastille dont les options étaient ouvertes perd son anneau de sélection, et chaque pastille atteinte par le cadre reçoit cet anneau à la place, au fil du glissement. Dans une voix qui n’est pas ouverte, la voix s’ouvre sur la première d’entre elles quand vous relâchez. Un appui sur une pastille qui n’atteint pas une autre pastille reste un clic sur cette pastille. Faites **Shift** + clic sur une pastille pour sélectionner toutes les pastilles depuis celle dont les options sont ouvertes jusqu’à elle, ou appuyez sur **Shift** avec les flèches, Home ou End. Dans la disposition pour téléphone, un cadre à la souris part d’entre les pastilles ; au doigt, maintenez une pastille de la voix ouverte, puis faites glisser le long de la rangée.

Tant que des pastilles sont sélectionnées, les options de la pastille sous la carte sont les leurs : la bande indique combien sont sélectionnées, et régler **actif ou non**, **articulation**, **accent**, **vélocité**, **ratchet**, **probabilité** ou **condition** l’applique à chaque pastille sélectionnée, en une seule étape d’annulation. Là où les pastilles diffèrent, aucun choix n’est allumé, une liste est vide et indique **Mixte**, et l’interrupteur est éteint avec **Mixte** à côté ; l’actionner les allume toutes. La vélocité montre la plage couverte par les pastilles, comme 89–99 : les boutons de pas, un glissement ou les flèches déplacent toutes les pastilles de la même quantité, en gardant leurs écarts, et une vélocité saisie amène la plus basse à cette valeur et les autres avec elle. Ces options n’ont pas d’engrenage tant que plusieurs pastilles sont sélectionnées, puisqu’un CC pilote une seule pastille. Coller et réinitialiser agissent sur chaque pastille sélectionnée ; copier et les déplacements attendent qu’une seule pastille soit sélectionnée.

Tant que des pastilles sont sélectionnées, le panneau Préréglages indique **Sur les 4 pastilles sélectionnées seulement**. Un préréglage pointé n’est essayé que sur ces pastilles, et le choisir y place ses pastilles, chacune étant la pastille du préréglage à la même place, avec les pastilles du préréglage répétées sur le motif. La longueur du motif, la cadence et la règle de la voix restent ce qu’elles sont. La barre **Modifier** agit elle aussi sur les pastilles sélectionnées, comme si elles étaient tout le motif : Doubler et Moitié les remplissent au lieu de changer la longueur du motif. Frappes, Longueur et Rotation redessinent toujours tout le motif.

Sélectionner une pastille quelconque efface la sélection, et son anneau revient sur cette pastille : un clic sur une pastille, un clic droit, les flèches sans Shift, ou un appui long. Il en va de même pour **Toutes les pastilles** dans le panneau et pour **Esc**. Fermer la voix l’efface aussi.

![Les Préréglages de la voix 1 ouverts sous sa carte, avec Son clave 3–2 pointé dans la liste et essayé sur les pastilles de la carte, dessinées en pointillés. Sous la liste, les champs euclidiens, la cadence et la barre Modifier.](/screenshots/presets.png)

## Rythmes euclidiens et retouches {#euclidean}

Sous la liste, **Frappes**, **Longueur** et **Rotation** dessinent un **rythme euclidien** : Frappes pastilles actives, réparties aussi régulièrement que possible sur un motif long de Longueur pastilles, décalées de Rotation pastilles vers la fin. Les champs partent des pastilles que la voix a — combien sont actives, quelle est la longueur du motif et de combien elles sont décalées — et tout changement redessine aussitôt les pastilles. Un rythme euclidien s’écrit E(frappes, longueur) : E(3, 8) est le tresillo, trois frappes sur huit pastilles.

Préréglage, Frappes, Longueur, Rotation et Cadence ont chacun un engrenage, si bien que l’enveloppe d’un pas peut changer le rythme de la voix. Une enveloppe de Préréglage ne modifie que les pastilles qui commencent pendant qu’elle tient un autre préréglage, pour un tour du motif, et jamais la cadence ; Frappes, Longueur et Rotation changent tout le pas. Le Préréglage d’une voix et ses réglages euclidiens ne peuvent pas être modulés tous les deux. Les pastilles que vous dessinez sont conservées, et les pas sans enveloppe les jouent telles que dessinées. Voir [Automatisation du motif](/docs/modulation#pattern-automation).

Viennent ensuite la **Cadence** de la voix, la même commande que dans sa bande, et la barre **Modifier** :

| Modifier | Ce que cela fait |
| --- | --- |
| Rétrograde | Joue les pastilles à l’envers. |
| Inverser | Éteint chaque pastille active et allume chaque pastille éteinte. |
| Miroir | Fait de la seconde moitié la première moitié jouée à l’envers. |
| Doubler | Joue chaque pastille deux fois, en doublant la longueur jusqu’à 16 pastilles. |
| Moitié | Garde une pastille sur deux, en divisant la longueur par deux. |
| Aléatoire | Mélange les pastilles, en en gardant autant d’actives. |
| Effacer / Remplir | Éteint toutes les pastilles, ou les allume toutes. |

Les pastilles se déplacent avec leurs options, et les notes tenues sur plusieurs pastilles restent jointes là où leurs pastilles restent côte à côte. La dernière ligne du panneau dit ce que sont les pastilles — combien sont actives, le rythme euclidien qu’elles forment et le préréglage correspondant, le cas échéant — et combien d’entre elles un pas atteint.

## Les préréglages intégrés {#preset-table}

Les préréglages, tels que la liste les montre. ● est une pastille active, ○ une pastille éteinte, et – une pastille tenue depuis la précédente, si bien que la note sonne à travers elle. Un préréglage règle sa propre cadence ; celui qui a une règle la règle aussi, et celui qui n’en a pas garde celle de la voix.

| Préréglage | Groupe | Pastilles | Cadence | Règle |
| --- | --- | --- | --- | --- |
| Quatre temps | Batterie | ● ○ ○ ○ ● ○ ○ ○ ● ○ ○ ○ ● ○ ○ ○ | 1/16 |  |
| Backbeat | Batterie | ○ ○ ○ ○ ● ○ ○ ○ ○ ○ ○ ○ ● ○ ○ ○ | 1/16 |  |
| Hi-hat en croches | Batterie | ● ○ ● ○ ● ○ ● ○ ● ○ ● ○ ● ○ ● ○ | 1/16 |  |
| Boom bap | Batterie | ● ○ ○ ○ ○ ○ ○ ● ○ ○ ● ○ ○ ○ ○ ○ | 1/16 |  |
| Shaker | Batterie | ● ● ● ○ ● ● ● ○ | 1/16 |  |
| Son clave 3–2 | Clave et latin | ● ○ ○ ● ○ ○ ● ○ ○ ○ ● ○ ● ○ ○ ○ | 1/16 |  |
| Rumba clave | Clave et latin | ● ○ ○ ● ○ ○ ○ ● ○ ○ ● ○ ● ○ ○ ○ | 1/16 |  |
| Tresillo | Clave et latin | ● ○ ○ ● ○ ○ ● ○ | 1/16 |  |
| Cinquillo | Clave et latin | ● ○ ● ● ○ ● ● ○ | 1/16 |  |
| Bossa nova | Clave et latin | ● ○ ○ ● ○ ○ ● ○ ○ ○ ● ○ ○ ● ○ ○ | 1/16 |  |
| Cáscara | Clave et latin | ● ○ ● ○ ● ● ○ ● ○ ● ○ ● ● ○ ● ○ | 1/16 |  |
| Cinq contre quatre | Polymétries | ● ○ ● ○ ● | 1/16 |  |
| Sept | Polymétries | ● ○ ● ○ ● ● ○ | 1/16 |  |
| Galop (triolet de croches) | Polymétries | ● – ● ● – ● ● – ● ● – ● | 1/8 T |  |
| Notes fantômes | Variations | ● ○ ● ○ ● ○ ● ● ● ○ ● ○ ● ○ ● ● | 1/16 |  |
| Break toutes les quatre | Variations | ● ○ ○ ○ ● ○ ○ ○ ● ○ ○ ○ ● ● ● ● (pastilles 14–16 sur 4:4) | 1/16 |  |
| Chaque pastille | Pulsations | ● ● ● ● ● ● ● ● | 1/16 |  |
| Noires | Pulsations | ● ● ● ● | 1/4 |  |
| Contretemps | Pulsations | ○ ● ○ ● ○ ● ○ ● | 1/8 |  |
| Une sur trois | Pulsations | ● ○ ○ | 1/16 |  |
| Tenue | Phrases | ● – – – | 1/4 |  |
| Noires liées | Phrases | ● – ● – ● – ● – | 1/8 |  |
| Croches pointées | Phrases | ● – – ● – – ● – – ● – – ● – – ○ | 1/16 |  |
| Charleston | Phrases | ● – – ● – ○ ○ ○ | 1/8 |  |
| Habanera | Phrases | ● – – ● ● – ● – | 1/16 |  |
| Pédale et réponse | Phrases | ● – – – ○ ● ● ● | 1/8 | Extrêmes |
| Arpège en course | Phrases | ● ● ● ● ● ● ● – | 1/16 | Montant |
| Appel et silence | Phrases | ● ● ○ ● – ○ ○ ○ | 1/8 |  |


## Conditions des pastilles {#dot-conditions}

La **Condition** d’une pastille décide à quels passages elle joue. Un passage est une visite de la voix sur cette pastille : chaque pastille a donc un passage chaque fois que son motif boucle. Les conditions cycliques fonctionnent comme les trigs conditionnels des machines Elektron. Une pastille dont la condition n’est pas Toujours porte une petite marque dans son coin.

Une pastille ne joue que si sa condition et son tirage de **Probabilité** réussissent tous les deux. Le menu des conditions dessine les huit premiers passages de chaque cycle à côté de son nom, comme le fait le tableau ci-dessous. Les cycles sont les mêmes que les [règles d’un saut](/docs/jumps#rules).

| Condition | Type | Quand elle joue | Passages 1 à 8 |
| --- | --- | --- | --- |
| Toujours | Constante | À chaque passage. La pastille n’a aucune restriction de cycle. | ● ● ● ● ● ● ● ● |
| 2:2 | Deuxième sur deux | Muette au premier passage ; joue au deuxième de chaque série de deux (passages 2, 4, 6, 8…). | ○ ● ○ ● ○ ● ○ ● |
| 3:3 | Troisième sur trois | Muette aux passages 1 et 2 ; joue au troisième de chaque série de trois (passages 3, 6, 9, 12…). | ○ ○ ● ○ ○ ● ○ ○ |
| 4:4 | Quatrième sur quatre | Muette aux passages 1 à 3 ; joue au quatrième de chaque série de quatre (passages 4, 8, 12, 16…). | ○ ○ ○ ● ○ ○ ○ ● |
| 5:5–8:8 | Dernière de cinq à huit | Joue au dernier passage de chaque série de cinq, six, sept ou huit. 8:8 ne joue qu’une fois sur huit passages. | ○ ○ ○ ○ ○ ○ ○ ● (8:8) |
| 1x | Une fois oui, une fois non | Alterne : joue un passage, saute le suivant. | ● ○ ● ○ ● ○ ● ○ |
| 2x | Deux fois oui, une fois non | Joue deux passages d’affilée, puis saute le troisième. | ● ● ○ ● ● ○ ● ● |
| 3x | Trois fois oui, une fois non | Joue trois passages d’affilée, puis saute le quatrième. | ● ● ● ○ ● ● ● ○ |
| 4x–7x | De quatre à sept fois oui, une fois non | Joue de quatre à sept passages d’affilée, puis en saute un. 7x ne saute que le huitième. | ● ● ● ● ● ● ● ○ (7x) |
| Précédent | Suit la pastille précédente | Ne joue que si la pastille précédente de la voix a joué. Si la précédente a échoué à son tirage de probabilité ou à sa condition, celle-ci reste muette. | Dépend de la pastille précédente |
| Non précédent | Inverse de Précédent | Ne joue que si la pastille précédente de la voix n’a pas joué. Utile pour des notes de repli et des réponses en alternance. | Dépend de la pastille précédente |

Précédent et Non précédent réagissent à la probabilité de la pastille qui les précède : les associer à une pastille de faible probabilité donne un motif qui varie à chaque boucle.

## Comprendre où commence un pas {#pattern-phase}

Par défaut, les motifs des voix continuent d’un pas du séquenceur à l’autre. Avec un pas d’une mesure et une voix à 1/8, le pas 1 utilise les pastilles 1 à 8 et le pas 2 les pastilles 9 à 16 d’un motif de seize pastilles. **Sync des voix** fait au contraire repartir les motifs à chaque pas.

Le piano roll et les couloirs de vélocité montrent les mêmes notes. Quand la séquence est arrêtée ou en pause, survolez une note dans le piano roll, ou sa sucette dans un couloir de vélocité, pour la mettre en évidence et faire rebondir une note sur la pastille qui l’a jouée, dessinée selon la cadence de la voix : une double croche pour une voix en doubles croches, une croche pointée pour une voix en croches pointées, et la cadence modulée là où le pas la module. Survolez une pastille pour détourer ses notes dans le piano roll.

## Voir les pastilles qu’atteint un pas {#pace-bands}

Derrière chaque couloir de motif, une **bande** ombrée marque les pastilles que cette voix joue pendant que le séquenceur reste sur un pas. Sa longueur découle des deux cadences : la **Cadence** du séquenceur divisée par celle de la voix. Face à un pas de 1 mesure, une voix à 1/16 atteint 16 pastilles, une voix à 1/8 en atteint 8, une voix à 1/4 en atteint 4 et une voix à 1/2 en atteint 2. Une bande ne couvre jamais plus de pastilles que le motif n’en compte.

Le chiffre à l’extrémité droite du couloir indique combien de fois le motif entier se déroule pendant ce pas : **1×** une fois, **½×** la moitié, **2⅔×** deux fois et deux tiers de plus. Une fraction trop longue pour la place est arrondie, et son info-bulle la donne exactement.

Quand la séquence est arrêtée, les bandes montrent le pas affiché dans l’éditeur. Pendant la lecture, elles suivent le pas qui sonne. Changez l’une ou l’autre cadence, et les bandes se redimensionnent aussitôt. Si le pas module la cadence ou la longueur de motif d’une voix, la bande montre la valeur modulée.

![Le pas 1 d’une séquence à 1 mesure. Des voix à la cadence 1/16, 1/8, 1/4 et 1/2 atteignent 16, 8, 4 et 2 pastilles.](/screenshots/pace-bands.png)

## Quand une bande déborde {#band-wraps}

Les motifs continuent d’un pas à l’autre : chaque bande commence donc là où le pas précédent s’est arrêté. Quand une bande dépasse la fin du motif, elle se divise en deux : une partie va jusqu’à la dernière pastille et le reste repart de la pastille 1. Les extrémités coupées sont carrées.

Ici, la voix 2 joue à la cadence 1/8 sur un motif de 12 pastilles. Le pas 1 atteint les pastilles 1 à 8 : le pas 2 joue donc les pastilles 9 à 12, puis 1 à 4. Avec **Sync des voix** activé, chaque pas repart de la pastille 1.

![Le pas 2 de la même séquence. La bande de la voix 2 se divise entre les pastilles 9 à 12 et 1 à 4 ; les voix 3 et 4 sont passées aux pastilles 5 à 8 et 3 à 4.](/screenshots/pace-bands-wrap.png)

## Repérer les voix qui jouent la même note {#collisions}

Quand deux voix ou plus font sonner la même touche au même moment, un **chevron** pointé vers le bas apparaît au-dessus de chaque pastille qui l’a jouée. Chaque collision a sa propre couleur : les chevrons d’une même couleur vont ensemble. Une voix qui refrappe sa propre touche ne crée pas de collision. Les chevrons décrivent le pas affiché dans l’éditeur.

Survolez une pastille marquée pour voir la touche et les autres voix dans son info-bulle. Les chevrons de ses collisions oscillent pendant le survol.

Cet exemple joue un seul accord, C4–E4–G4, par pas d’une demi-mesure. La voix 1 utilise **Montant** à la cadence 1/16 : elle monte donc dans l’accord. La voix 2 utilise **Plus grave** à la cadence 1/8 : elle joue donc C4 sur chaque pastille. Leurs premières pastilles jouent C4 ensemble (en rouge). La septième pastille de la voix 1 revient à C4 pendant que la voix 2 joue sa quatrième (en jaune).

![Des chevrons rouges et jaunes marquent deux collisions sur C4 entre la voix 1 et la voix 2.](/screenshots/collision-dots.png)

## Les collisions dans le piano roll {#collisions-piano-roll}

Le piano roll sous les couloirs de motif montre les mêmes collisions : des notes de voix différentes sur la même touche, qui se chevauchent dans le temps. Chaque note est dessinée dans la couleur de sa voix. Repliez le clavier sur les touches que joue la séquence pour les rapprocher.

Pointez une pastille pour détourer ses notes dans le piano roll. Ici, l’onglet **Vélocité** de la voix 2 est ouvert et la souris est sur sa première pastille : son C4 au début de la mesure sonne avec le premier de la voix 1. À mi-chemin du deuxième temps, le quatrième C4 de la voix 2 rencontre le septième de la voix 1.

![La première pastille de la voix 2 sous la souris, son C4 détouré dans le piano roll là où le C4 de la voix 1 sonne en même temps.](/screenshots/collisions.png)

## Réutiliser un jeu de voix {#reuse-patterns}

Utilisez les flèches de l’en-tête **Motifs** au-dessus des couloirs pour importer ou exporter un fichier `.midiseqpat.json`. Il contient les réglages et les motifs des quatre voix. L’import remplace les voix en une seule étape d’annulation et laisse intacts le séquenceur et ses pas.
