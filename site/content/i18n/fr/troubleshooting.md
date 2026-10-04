---
title: Dépannage
group: Référence
description: Vérifiez le trajet du signal, les filtres d’enregistrement et les règles de lecture quand quelque chose sonne mal.
order: 16
---

## Il n’y a aucun son {#no-sound}

1. Lisez la note dans le coin inférieur gauche de l’application, s’il y en a une.
2. Vérifiez **Réglages → MIDI → Sorties**. Activez le synthé intégré ou le port MIDI voulu.
3. Si vous utilisez le synthé, attendez que sa SoundFont soit chargée, puis cliquez sur Lecture.
4. Assurez-vous qu’une voix est activée, qu’elle a des pastilles actives dans son motif et qu’elle lit un pas qui contient des notes. Vérifiez sa vélocité.
5. Pour le MIDI externe, vérifiez dans l’application qui reçoit l’entrée, le canal, l’écoute de la piste et l’instrument.

Un silence ne joue volontairement aucune note. Un ajustement à la gamme réglé sur Exclure peut aussi rendre muettes les notes hors gamme.

## Mon appareil MIDI n’apparaît pas {#missing-midi}

Branchez l’appareil ou lancez l’utilitaire de port virtuel avant d’aller dans **Réglages → MIDI**. Autorisez l’accès MIDI dans les autorisations du site du navigateur. Si PUNCHER signale un accès bloqué, utilisez **Réessayer** après avoir changé cette autorisation.

Utilisez un navigateur qui [prend en charge Web MIDI](/docs/introduction#browser-support). Safari a besoin d’une [extension](/docs/midi#safari). Un navigateur ne peut pas créer de port MIDI virtuel pour vous : utilisez [loopMIDI](/docs/midi#loopmidi) sous Windows ou le [Gestionnaire IAC](/docs/midi#macos) sur Mac.

## L’enregistrement n’avance pas {#recording}

L’enregistrement ne passe au pas suivant qu’une fois **Notes/pas** atteint. Rejouer la même touche ne remplit pas d’emplacement supplémentaire. Vérifiez le filtre d’entrée et la gamme sélectionnée, qui peuvent rejeter ou fusionner les notes que vous jouez. Baissez Notes/pas si vous voulez moins de notes dans chaque pas.

## Le rythme change d’un pas à l’autre {#unexpected-rhythm}

Les motifs des voix continuent normalement d’un pas à l’autre. Activez **Sync des voix** pour les faire repartir à chaque pas. Quand la lecture varie, vérifiez la probabilité et les conditions des pastilles, les règles de saut et la modulation.

Si la séquence reste sur un pas, vérifiez l’action **Maintenir**, le Verrou et toute enveloppe de Maintenir. Une enveloppe de Maintenir encore sur Actif à la fin du pas peut faire répéter le pas sans fin.

## Signaler un problème {#report-a-problem}

Si le problème persiste, [ouvrez un ticket sur GitHub](https://github.com/SamEdwards-1/puncher-midi-sequencer/issues). Indiquez votre navigateur et votre système d’exploitation, les étapes pour reproduire le problème, et ce que vous vous attendiez à entendre ou à voir. Un petit patch enregistré aide à reproduire les problèmes de séquencement. Retirez tout contenu que vous ne voulez pas partager avant de le joindre.
