---
title: Dépannage
group: Référence
description: Vérifiez le trajet du signal, les filtres d’enregistrement et les règles de lecture quand quelque chose sonne mal.
order: 17
---

## Il n’y a pas de son {#no-sound}

1. Lisez le message en bas à gauche, ou en haut à gauche s’il s’est déplacé pour dégager une commande.
2. Dans **Réglages → MIDI → Sorties**, activez le synthé intégré ou le port voulu.
3. Attendez le chargement du SoundFont, puis lancez la lecture.
4. Vérifiez qu’une voix est activée, avec des pastilles actives, des notes sur le pas et une vélocité audible.

## Mon appareil MIDI n’apparaît pas {#missing-midi}

Branchez l’appareil ou lancez l’utilitaire de port virtuel avant d’aller dans **Réglages → MIDI**. Autorisez l’accès MIDI dans les autorisations du site du navigateur. Si PUNCHER signale un accès bloqué, utilisez **Réessayer** après avoir changé cette autorisation.

Utilisez un navigateur qui [prend en charge Web MIDI](/docs/introduction#browser-support). Safari a besoin d’une [extension](/docs/midi#safari). Un navigateur ne peut pas créer de port MIDI virtuel pour vous : utilisez [loopMIDI](/docs/midi#loopmidi) sous Windows ou le [Gestionnaire IAC](/docs/midi#macos) sur Mac.

## Le MIDI n’arrive plus à une autre application sous Windows {#midi-stopped-windows}

Si un port qui fonctionnait devient muet alors que l’application émettrice joue toujours et que le compteur de loopMIDI continue de monter, le problème vient peut-être de Windows et non de l’une des applications. Redémarrez le service MIDI de Windows :

1. Fermez vos applications de musique.
2. Ouvrez PowerShell en tant qu’administrateur et exécutez :

   ```powershell
   Restart-Service midisrv
   ```

3. Rouvrez vos applications et choisissez à nouveau les ports s’ils ont été perdus.

Ce problème a été observé sans aucun PUNCHER chargé et sa cause est inconnue. Un redémarrage a rétabli le MIDI quand il a été essayé, mais ce n’est pas une solution durable : le MIDI s’est de nouveau arrêté plus tard, puis est revenu tout seul. Avant de mettre en cause un routage, vérifiez le port avec une autre application.

## L’enregistrement n’avance pas {#recording}

Un pas avance seulement quand il atteint **Notes par pas**. Rejouer la même touche ne remplit pas une autre place. Vérifiez filtre d’entrée et gamme : ils peuvent rejeter ou fusionner les notes. Réduisez Notes par pas pour en enregistrer moins.

## Le rythme change d’un pas à l’autre {#unexpected-rhythm}

Les motifs des voix continuent normalement d’un pas à l’autre. Activez **Sync des voix** pour les faire repartir à chaque pas. Quand la lecture varie, vérifiez la probabilité et les conditions des pastilles, les règles de saut et la modulation.

Si la séquence reste sur un pas, vérifiez l’action **Maintenir**, le Verrou et toute enveloppe de Maintenir. Une enveloppe de Maintenir encore sur Actif à la fin du pas peut faire répéter le pas sans fin.
