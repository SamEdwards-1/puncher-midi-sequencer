---
title: Riešenie problémov
group: Referencia
description: Keď niečo neznie, ako má, skontrolujte cestu signálu, filtre nahrávania a pravidlá prehrávania.
order: 16
---

## Nie je počuť žiadny zvuk {#no-sound}

1. Prečítajte si oznámenie v ľavom dolnom rohu aplikácie, ak tam nejaké je.
2. Skontrolujte **Nastavenia → MIDI → Výstupy**. Zapnite vstavaný syntetizátor alebo požadovaný MIDI port.
3. Ak používate syntetizátor, počkajte, kým sa načíta jeho SoundFont, a potom kliknite na Prehrať.
4. Uistite sa, že je hlas zapnutý, má aktívne bodky vzoru a číta krok s notami. Skontrolujte jeho velocity.
5. Pri externom MIDI skontrolujte v prijímajúcej aplikácii vstup, kanál, monitoring stopy a nástroj.

Pomlčka zámerne nehrá žiadne noty. Noty mimo stupnice môže stíšiť aj nastavenie Do stupnice s hodnotou Vynechať.

## Chýba moje MIDI zariadenie {#missing-midi}

Skôr než skontrolujete **Nastavenia → MIDI**, pripojte zariadenie alebo spustite nástroj na virtuálne porty. V povoleniach stránky v prehliadači povoľte prístup k MIDI. Ak PUNCHER hlási zablokovaný prístup, po zmene povolenia použite **Skúsiť znova**.

Použite prehliadač, ktorý [podporuje Web MIDI](/docs/introduction#browser-support). Safari potrebuje [rozšírenie](/docs/midi#safari). Prehliadač za vás virtuálny MIDI port nevytvorí: vo Windows použite [loopMIDI](/docs/midi#loopmidi), na Macu [Ovládač IAC](/docs/midi#macos).

## Nahrávanie sa neposúva {#recording}

Nahrávanie prejde na ďalší krok, až keď krok dosiahne počet nôt v nastavení **Noty kroku**. Opakované zahratie tej istej klávesy ďalšie miesto nezaplní. Skontrolujte vstupný filter a vybranú stupnicu, ktoré môžu hrané noty odmietnuť alebo zlúčiť. Ak chcete v každom kroku menej nôt, znížte Noty kroku.

## Rytmus sa medzi krokmi mení {#unexpected-rhythm}

Vzory hlasov normálne pokračujú cez zmeny krokov. Ak ich chcete na každom kroku spustiť odznova, zapnite **Synchr. hlasy**. Keď sa prehrávanie mení, skontrolujte šancu a podmienky bodiek, pravidlá skokov a moduláciu.

Ak sekvencia ostáva na jednom kroku, skontrolujte akciu **Držať**, Aretáciu a prípadnú obálku akcie Držať. Obálka Držať, ktorá je na konci kroku stále na hodnote Zapnuté, môže krok opakovať stále dokola.

## Nahlásenie problému {#report-a-problem}

Ak problém pretrváva, [založte issue na GitHube](https://github.com/SamEdwards-1/puncher-midi-sequencer/issues). Uveďte svoj prehliadač a operačný systém, postup, ktorým sa problém dá vyvolať, a čo ste očakávali, že budete počuť alebo vidieť. Malý uložený patch pomáha zreprodukovať problémy so sekvenciou. Pred priložením z neho odstráňte všetko, čo nechcete zdieľať.
