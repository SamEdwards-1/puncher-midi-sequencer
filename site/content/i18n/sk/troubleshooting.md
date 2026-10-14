---
title: Riešenie problémov
group: Referencia
description: Keď niečo neznie, ako má, skontrolujte cestu signálu, filtre nahrávania a pravidlá prehrávania.
order: 17
---

## Nič nepočuť {#no-sound}

1. Čítajte správu vľavo dole, prípadne hore, ak uvoľnila ovládač.
2. **Nastavenia → MIDI → Výstupy**: zapnite syntetizátor alebo port.
3. Počkajte na SoundFont a spustite prehrávanie.
4. Overte povolený hlas, aktívne body, noty v kroku a dynamiku.

## Chýba moje MIDI zariadenie {#missing-midi}

Skôr než skontrolujete **Nastavenia → MIDI**, pripojte zariadenie alebo spustite nástroj na virtuálne porty. V povoleniach stránky v prehliadači povoľte prístup k MIDI. Ak PUNCHER hlási zablokovaný prístup, po zmene povolenia použite **Skúsiť znova**.

Použite prehliadač, ktorý [podporuje Web MIDI](/docs/introduction#browser-support). Safari potrebuje [rozšírenie](/docs/midi#safari). Prehliadač za vás virtuálny MIDI port nevytvorí: vo Windows použite [loopMIDI](/docs/midi#loopmidi), na Macu [Ovládač IAC](/docs/midi#macos).

## Nahrávanie nepostupuje {#recording}

Krok postúpi po naplnení **Noty na krok**. Opakovaný kláves nepridá slot. Filter a stupnica môžu odmietnuť či spojiť noty. Znížte počet pre menej nôt na krok.

## Rytmus sa medzi krokmi mení {#unexpected-rhythm}

Vzory hlasov normálne pokračujú cez zmeny krokov. Ak ich chcete na každom kroku spustiť odznova, zapnite **Synchr. hlasy**. Keď sa prehrávanie mení, skontrolujte šancu a podmienky bodiek, pravidlá skokov a moduláciu.

Ak sekvencia ostáva na jednom kroku, skontrolujte akciu **Držať**, Aretáciu a prípadnú obálku akcie Držať. Obálka Držať, ktorá je na konci kroku stále na hodnote Zapnuté, môže krok opakovať stále dokola.
