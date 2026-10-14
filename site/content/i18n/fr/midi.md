---
title: Connecter le MIDI
group: Pour commencer
description: Routez les voix vers un instrument, enregistrez depuis un clavier ou utilisez le son intégré de PUNCHER.
order: 4
---

## Utiliser le synthé intégré {#built-in-synth}

Dans **Réglages → MIDI → Sorties**, cochez **Synthé intégré**. Sélectionnez une voix pour choisir son instrument General MIDI. Aucun port MIDI externe n’est nécessaire.

Sous **Réglages → SoundFont**, vous pouvez ajouter des fichiers **SF2, SF3 ou DLS**. La SoundFont sélectionnée sert à la fois au jeu en direct du synthé et au rendu audio. Les SoundFonts sont stockées dans le navigateur.

![Choisissez la SoundFont qu’utilisent le synthé intégré et le rendu audio.](/screenshots/settings-soundfont.png)

## Envoyer du MIDI vers un autre instrument {#external-output}

1. Branchez votre matériel MIDI, ou créez un port MIDI virtuel pour une autre application : avec [loopMIDI](#loopmidi) sous Windows, ou le [Gestionnaire IAC](#macos) sur Mac.
2. Dans votre DAW ou votre instrument, activez ce port comme entrée. Armez la piste qui reçoit ou mettez-la en écoute, si besoin.
3. Dans PUNCHER, cochez le même port sous **Réglages → MIDI → Sorties**.
4. Faites correspondre les instruments qui reçoivent aux canaux MIDI des voix. Chaque voix a un canal différent.

Une sortie cochée reçoit toute la séquence. **Sorties par voix** permet d’envoyer certaines voix vers des ports supplémentaires. Pour séparer complètement les voix, laissez les sorties partagées décochées et assignez un port à chaque voix. Les CC des pas et l’horloge ne vont qu’aux sorties partagées cochées.

![Les sorties partagées transportent toutes les voix. Les sorties par voix ajoutent des routages individuels.](/screenshots/settings-midi.png)

## Windows : ports virtuels avec loopMIDI {#loopmidi}

Windows n’a aucun moyen intégré de faire passer du MIDI d’une application à une autre. [loopMIDI](https://www.tobias-erichsen.de/software/loopmidi.html), un utilitaire gratuit de Tobias Erichsen, crée des ports MIDI virtuels vers lesquels toute application peut envoyer, ou depuis lesquels elle peut recevoir.

1. Téléchargez et installez loopMIDI, puis ouvrez-le.
2. Tapez un nom pour le port, par exemple `PUNCHER out`, et appuyez sur **+**.
3. Rechargez PUNCHER, ou rouvrez **Réglages → MIDI**. Le port apparaît sous **Sorties** et **Entrées**.
4. Cochez-le sous **Sorties** dans PUNCHER, et choisissez-le comme entrée MIDI dans votre DAW.

loopMIDI doit être lancé pour que ses ports existent. Activez son option de démarrage avec Windows si vous l’utilisez souvent.

## macOS : Configuration audio et MIDI {#macos}

Un Mac gère les appareils MIDI dans **Configuration audio et MIDI**, dans **Applications → Utilitaires**. Choisissez **Fenêtre → Afficher le studio MIDI** pour voir les appareils connectés. Le guide d’Apple explique comment [configurer des appareils MIDI](https://support.apple.com/guide/audio-midi-setup/set-up-midi-devices-ams875bae1e0/mac).

Pour envoyer du MIDI vers une autre application sur le même Mac, utilisez le **Gestionnaire IAC** intégré :

1. Dans le studio MIDI, double-cliquez sur **Gestionnaire IAC**.
2. Cochez **Le périphérique est en ligne**. Ajoutez d’autres ports avec **+** si vous voulez des routages séparés.
3. Rechargez PUNCHER. Les ports IAC apparaissent sous **Sorties** et **Entrées** dans **Réglages → MIDI**.

## Safari {#safari}

Safari ne prend pas en charge Web MIDI. Pour utiliser des appareils MIDI dans Safari, installez l’[extension Safari WebMIDI](https://triglavmodular.hu/mods/safari-webmidi/), proposée par un tiers, et autorisez-la sur ce site. Sans elle, seul le synthé intégré est disponible. Edge, Chrome, Opera et Firefox prennent directement en charge Web MIDI ; voir [Navigateurs compatibles](/docs/introduction#browser-support).

## Recevoir des notes et des contrôleurs {#midi-input}

Cochez votre clavier sous **Entrées**. Vous pouvez activer plusieurs entrées. Utilisez le **Filtre d’entrée** pour choisir les canaux, la plage de notes, la transposition et les CC. Suivez ensuite [Enregistrer votre jeu](/docs/recording).

Si le navigateur bloque l’accès, autorisez les appareils MIDI dans les autorisations du site, dans le navigateur, puis appuyez sur **Réessayer** dans PUNCHER.

## Horloge MIDI {#clock}

PUNCHER peut envoyer l’horloge MIDI, le départ et l’arrêt à chaque sortie cochée. Une pause envoie un arrêt, et la reprise de la lecture envoie un message de reprise. L’horloge envoie 24 impulsions par temps. Vous pouvez la désactiver dans **Réglages → MIDI**.

PUNCHER peut aussi suivre le **tempo** d’une horloge reçue sur une entrée activée. Les messages de départ et d’arrêt entrants sont ignorés : vous gardez la main sur le transport de PUNCHER.
