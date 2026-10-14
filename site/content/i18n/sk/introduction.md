---
title: Úvod
group: Začíname
description: Čo je PUNCHER, ako hrá a v ktorých prehliadačoch beží.
order: 1
---

## Čo je PUNCHER {#what-it-is}

PUNCHER je krokový MIDI sekvencér, ktorý beží vo vašom prehliadači. Nič sa neinštaluje: otvorte stránku a začnite zadávať noty. Vaša práca zostáva v prehliadači, kým neuložíte patch alebo neexportujete súbor MIDI.

Sekvencér prechádza mriežkou s najviac 64 krokmi a každý krok obsahuje akord s najviac štyrmi notami. Štyri **hlasy** čítajú aktuálny krok a každý ho hrá po svojom, s vlastným rytmickým vzorom, rýchlosťou, pravidlom výberu noty a nástrojom. Z jedného akordu sa tak naraz môže stať basová linka, arpeggio aj pad.

Podmienené skoky menia trasu mriežkou počas hrania. Obálky velocity a CC tvarujú každý krok a modulácia umožňuje, aby obálka kroku menila nastavenia hlasov aj sekvencéra.

## Cez čo ho môžete hrať {#sound}

PUNCHER má **vstavaný syntetizátor**, ktorý hrá nástroje General MIDI zo SoundFontu, takže sekvenciu počujete aj bez akéhokoľvek MIDI hardvéru. Dokáže tiež posielať MIDI do DAW, hardvérového syntetizátora či inej aplikácie a nahrávať z MIDI klávesov. Pozrite si [Pripojenie MIDI](/docs/midi).

## Podpora prehliadačov {#browser-support}

PUNCHER sa k MIDI zariadeniam dostane cez **Web MIDI**. Podporujú ho tieto prehliadače:

| Prehliadač | Verzia |
| --- | --- |
| Microsoft Edge | 79 alebo novšia |
| Google Chrome | 43 alebo novšia |
| Opera | 30 alebo novšia |
| Mozilla Firefox | 108 alebo novšia |

Keď PUNCHER prvýkrát požiada o MIDI, prehliadač si od vás vypýta povolenie. Firefox vás vyzve, aby ste pridali doplnok s povolením pre stránku.

Safari vlastné Web MIDI nemá. Potrebuje [rozšírenie tretej strany](https://triglavmodular.hu/mods/safari-webmidi/). Pozrite si [Safari](/docs/midi#safari).

V prehliadači bez Web MIDI zobrazí PUNCHER pri otvorení upozornenie. Vstavaný syntetizátor hrá aj tak, ale k MIDI portom a klávesom sa nedostane.
