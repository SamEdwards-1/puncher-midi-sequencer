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

## MIDI vo Windows prestalo prichádzať do inej aplikácie {#midi-stopped-windows}

Ak port, ktorý fungoval, stíchne, hoci odosielajúca aplikácia stále hrá a počítadlo v loopMIDI stále rastie, chyba môže byť vo Windows, a nie v niektorej z aplikácií. Reštartujte službu Windows MIDI:

1. Zatvorte hudobné aplikácie.
2. Otvorte PowerShell ako správca a spustite:

   ```powershell
   Restart-Service midisrv
   ```

3. Znova otvorte aplikácie a ak sa porty stratili, vyberte ich znova.

Stalo sa to aj bez načítaného PUNCHERa a príčina nie je známa. Reštart MIDI obnovil, keď sa vyskúšal, ale nie je to trvalé riešenie: MIDI neskôr znova prestalo fungovať a samo sa vrátilo. Skôr než budete viniť smerovanie, overte port inou aplikáciou.

## Nahrávanie nepostupuje {#recording}

Krok postúpi po naplnení **Noty na krok**. Opakovaný kláves nepridá slot. Filter a stupnica môžu odmietnuť či spojiť noty. Znížte počet pre menej nôt na krok.

## Rytmus sa medzi krokmi mení {#unexpected-rhythm}

Vzory hlasov normálne pokračujú cez zmeny krokov. Ak ich chcete na každom kroku spustiť odznova, zapnite **Synchr. hlasy**. Keď sa prehrávanie mení, skontrolujte šancu a podmienky bodiek, pravidlá skokov a moduláciu.

Ak sekvencia ostáva na jednom kroku, skontrolujte akciu **Držať**, Aretáciu a prípadnú obálku akcie Držať. Obálka Držať, ktorá je na konci kroku stále na hodnote Zapnuté, môže krok opakovať stále dokola.
