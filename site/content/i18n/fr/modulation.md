---
title: Modulation
group: Façonner le jeu
description: Servez-vous de l’enveloppe d’un pas pour changer des réglages des voix, du séquenceur ou des actions de jeu.
order: 10
---

## Relier une enveloppe à un réglage {#bind-a-setting}

Survolez l’étiquette d’un réglage et cliquez sur son **engrenage**. Choisissez un CC et la plage de valeurs qu’il doit couvrir, puis appuyez sur **Moduler**. PUNCHER propose un numéro de contrôleur MIDI inutilisé et sans fonction définie. Deux réglages ne peuvent pas partager un CC.

L’enveloppe s’ouvre sur le pas sélectionné, à la valeur actuelle du réglage. Dessinez un changement pour entendre la modulation. Son axe vertical montre les vraies valeurs du réglage, comme des cadences de notes ou des règles, au lieu des valeurs brutes de CC. **De** est le bas de la plage et **À** le haut, de sorte que la ligne de l’enveloppe monte quand la valeur augmente. Une cadence plus longue compte comme plus haute : 1/16 est donc sous 1 mesure.

![La cadence de la voix 1 est pilotée par une enveloppe de CC, sur une plage allant de la triple croche à la croche.](/screenshots/modulation.png)

## Valeurs de base et valeurs de lecture {#base-values}

Un pas doté d’une enveloppe de CC liée pilote le réglage. Un pas sans enveloppe utilise la valeur enregistrée du champ. Pendant la lecture, le champ affiche la valeur de l’enveloppe, dans la couleur de l’enveloppe. Survolez ou modifiez le champ pour voir et changer sa valeur enregistrée.

Cliquez de nouveau sur l’engrenage pour changer l’assignation, retrouver les pas concernés ou retirer la liaison. Retirer une liaison conserve les enveloppes, en tant que CC ordinaires.

## Quand les changements s’appliquent {#timing}

La **Cadence** du séquenceur à l’entrée du pas fixe sa durée. **Sync des voix** lit sa valeur Off/On à l’entrée. **Notes par pas** change la limite active sans supprimer les notes stockées. Les réglages des voix suivent leurs enveloppes pendant le jeu.

Les actions **Hold**, **Sync**, **Flip** et **Transpose** acceptent des enveloppes Off/On via leurs engrenages, y compris les petites icônes au-dessus de la grille. Hold et Flip sont lus en fin de pas, Sync à l’entrée et Transpose à chaque note. Hold laissé sur On à la fin peut répéter le pas indéfiniment.

**Activer** est l’interrupteur enregistré au début des outils du motif, au-dessus des points. Son engrenage relie l’automation CC, lue à chaque point.

L’automatisation d’**Activer** est lue à chaque pastille. L’interrupteur Activer change la valeur enregistrée ; **Solo** isole l’écoute indépendamment, sans engrenage d’automatisation. **Canal** change le canal des nouvelles notes. **Instrument** envoie un changement de programme avant la note suivante si nécessaire, puis reprend la valeur enregistrée sur un pas sans enveloppe. Les exports MIDI incluent ces programmes.

**Taille**, **Direction**, **Boucle**, **Gamme**, tonique, **Transposition** et **Ajustement à l’enregistrement** du séquenceur ne sont plus modulables. À l’ouverture, les anciens patches perdent ces liaisons mais gardent leurs enveloppes comme CC ordinaires. La transposition et l’ajustement à la gamme propres à chaque voix restent modulables.

## Moduler une pastille {#dot-options}

Cliquez sur une pastille, ou faites un clic droit pour ne pas la changer, pour afficher ses options. **Articulation**, **Ratchet**, **Probabilité** et **Condition** ont chacun un engrenage au survol, liant cette option de cette pastille et cette voix à son CC. La valeur est lue à chaque visite.

**Accent** et **Vélocité** n’ont pas d’engrenage : réglez-les sur la pastille ou dans l’[onglet Vélocité](/docs/envelopes#velocity). Leurs anciennes modulations sont retirées à l’ouverture, mais les enveloppes restent des CC simples.

La modulation appartient à la position : décaler, échanger ou insérer des pastilles ne la déplace pas.

## Moduler le rythme d’une voix {#rhythm}

Dans les [Préréglages](/docs/voices#rhythm-presets), **Préréglage**, **Frappes**, **Longueur**, **Rotation** et **Cadence** ont un engrenage. Celui de Préréglage apparaît à droite de la ligne survolée ou ciblée au clavier ; toutes les lignes ouvrent la même modulation. Elle parcourt la liste, puis [vos préréglages](/docs/voices#custom-presets) sous Personnalisé. Sa première valeur, **Tel que dessiné**, garde vos pastilles. Une nouvelle modulation va de cette valeur au dernier préréglage. **De** et **À** incluent vos préréglages ; en supprimer un fait jouer les pastilles dessinées à sa place.

Frappes, Longueur et Rotation sont les valeurs euclidiennes ; leurs enveloppes portent ces noms avec « euclidien ». La longueur euclidienne redessine les pastilles et fixe leur nombre, contrairement à **Motif**.

Vos pastilles restent stockées. Sans enveloppe, ou quand sa valeur correspond au préréglage ou au rythme euclidien déjà dessiné, elles jouent telles quelles, modifications manuelles comprises. Seule une valeur différente les transforme.

## Automatiser le motif {#pattern-automation}

L’enveloppe de Préréglage ne change que la partie qu’elle recouvre. Chaque pastille lit la valeur à son départ : si elle désigne un autre préréglage, elle joue sa pastille au même emplacement, en répétant ce préréglage sur le motif. **Tel que dessiné**, ou le préréglage déjà présent, garde vos points. Passer à Contretemps au milieu du pas ne change donc que sa seconde moitié.

L’enveloppe couvre un tour depuis le début du pas : longueur du motif multipliée par cadence initiale. Si le pas est plus long, le reste revient à la valeur initiale de l’enveloppe.

Seules les pastilles changent. **Motif**, **Cadence** et **Règle** restent ceux de la voix, avec leurs propres engrenages. Quand Préréglage est modulé, l’engrenage Cadence du panneau est désactivé ; utilisez celui de la bande de la voix.

## Automatisation euclidienne {#euclidean-automation}

Frappes, Longueur et Rotation sont lues en début de pas et restent fixes durant celui-ci. Si leurs valeurs diffèrent, elles activent et désactivent les pastilles selon ce rythme en gardant leurs autres options. Une modulation de la longueur du **Motif** a le dernier mot.

Préréglage et réglages euclidiens ne se modulent pas ensemble : les engrenages de l’autre mode sont désactivés, et le panneau explique pourquoi. Un ancien patch modulant les deux conserve Préréglage ; les autres liaisons disparaissent, leurs enveloppes restant des CC simples.

Pendant la lecture, le panneau montre le préréglage et les valeurs du pas dans la couleur de l’enveloppe. Les pastilles de la carte restent celles dessinées.

## Envoyer les CC de modulation {#external-ccs}

Les enveloppes de modulation envoient aussi leurs messages de CC MIDI, sauf si **Réglages → MIDI → Envoyer les CC de modulation** est désactivé. Désactivez-le quand le contrôleur risquerait de modifier involontairement un instrument externe. L’export MIDI a son propre choix **CC de modulation**.
