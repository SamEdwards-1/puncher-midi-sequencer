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

La durée d’un pas est fixée par la cadence du séquenceur au moment où le pas commence. Les voix suivent leurs enveloppes pendant qu’elles jouent. Taille, Direction et Boucle sont lues sur le pas sortant, à chaque transition. Les changements de Taille ou de Notes/pas conservent les pas et les notes stockés en dessous.

**Maintenir**, **Sync**, **Retourner** et **Transposer** acceptent aussi la modulation, depuis l’engrenage de leurs boutons d’action. Leurs enveloppes utilisent Inactif et Actif. Maintenir et Retourner sont lus à la fin du pas, Sync à l’entrée dans le pas, et Transposer à chaque note.

## Envoyer les CC de modulation {#external-ccs}

Les enveloppes de modulation envoient aussi leurs messages de CC MIDI, sauf si **Réglages → MIDI → Envoyer les CC de modulation** est désactivé. Désactivez-le quand le contrôleur risquerait de modifier involontairement un instrument externe. L’export MIDI a son propre choix **CC de modulation**.
