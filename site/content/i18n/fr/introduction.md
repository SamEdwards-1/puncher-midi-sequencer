---
title: Introduction
group: Pour commencer
description: Ce qu’est PUNCHER, comment il joue et dans quels navigateurs il fonctionne.
order: 1
---

## Ce qu’est PUNCHER {#what-it-is}

PUNCHER est un séquenceur pas à pas MIDI qui fonctionne dans votre navigateur. Rien à installer : ouvrez la page et commencez à saisir des notes. Votre travail reste dans le navigateur jusqu’à ce que vous enregistriez un patch ou exportiez un fichier MIDI.

Le séquenceur parcourt une grille de 64 pas au plus, et chaque pas contient un accord de quatre notes au plus. Quatre **voix** lisent le pas en cours et le jouent chacune à sa façon, avec son propre motif rythmique, sa cadence, sa règle de note et son instrument. Un même accord peut devenir à la fois une ligne de basse, un arpège et une nappe.

Les sauts conditionnels modifient le parcours dans la grille pendant la lecture. Des enveloppes de vélocité et de CC façonnent chaque pas, et la modulation permet à l’enveloppe d’un pas de changer les réglages des voix et du séquenceur.

## Pour l’entendre {#sound}

PUNCHER dispose d’un **synthé intégré** qui joue les instruments General MIDI d’une SoundFont : vous pouvez donc écouter une séquence sans aucun matériel MIDI. Il peut aussi envoyer du MIDI vers un DAW, un synthé matériel ou une autre application, et enregistrer depuis un clavier MIDI. Voir [Connecter le MIDI](/docs/midi).

## Navigateurs compatibles {#browser-support}

PUNCHER accède aux appareils MIDI grâce à **Web MIDI**. Ces navigateurs le prennent en charge :

| Navigateur | Version |
| --- | --- |
| Microsoft Edge | 79 ou ultérieure |
| Google Chrome | 43 ou ultérieure |
| Opera | 30 ou ultérieure |
| Mozilla Firefox | 108 ou ultérieure |

La première fois que PUNCHER demande l’accès au MIDI, le navigateur vous demande votre autorisation. Firefox vous demande d’ajouter un module complémentaire d’autorisation pour le site.

Safari n’a pas de Web MIDI à lui. Il lui faut une [extension tierce](https://triglavmodular.hu/mods/safari-webmidi/). Voir [Safari](/docs/midi#safari).

Dans un navigateur sans Web MIDI, PUNCHER affiche un avertissement à l’ouverture. Le synthé intégré joue toujours, mais les ports MIDI et les claviers restent hors d’atteinte.
