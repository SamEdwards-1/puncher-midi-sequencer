---
title: Pripojenie MIDI
group: Začíname
description: Smerujte hlasy do nástroja, nahrávajte z klávesov alebo použite vstavaný zvuk aplikácie PUNCHER.
order: 4
---

## Vstavaný syntetizátor {#built-in-synth}

V časti **Nastavenia → MIDI → Výstupy** zaškrtnite **Vstavaný syntetizátor**. Vyberte hlas a zvoľte jeho nástroj General MIDI. Žiadny externý MIDI port nie je potrebný.

V časti **Nastavenia → SoundFont** môžete pridať súbory **SF2, SF3 alebo DLS**. Vybraný SoundFont slúži na živé prehrávanie syntetizátora aj na renderovanie zvuku. SoundFonty sa ukladajú v prehliadači.

![Zvoľte SoundFont, ktorý používa vstavaný syntetizátor a renderovanie zvuku.](/screenshots/settings-soundfont.png)

## Posielanie MIDI do iného nástroja {#external-output}

1. Pripojte svoj MIDI hardvér alebo vytvorte virtuálny MIDI port pre inú aplikáciu: vo Windows pomocou [loopMIDI](#loopmidi), na Macu pomocou [ovládača IAC](#macos).
2. V DAW alebo nástroji zapnite tento port ako vstup. Podľa potreby pripravte prijímajúcu stopu na nahrávanie alebo zapnite jej monitoring.
3. V aplikácii PUNCHER zaškrtnite ten istý port v časti **Nastavenia → MIDI → Výstupy**.
4. Nastavte prijímajúce nástroje na MIDI kanály hlasov. Každý hlas má iný kanál.

Zaškrtnutý výstup dostáva celú sekvenciu. **Výstupy hlasov** môžu posielať jednotlivé hlasy na ďalšie porty. Ak chcete hlasy úplne oddeliť, nechajte spoločné výstupy nezaškrtnuté a každému hlasu priraďte port. CC krokov a hodiny idú iba na spoločné zaškrtnuté výstupy.

![Spoločné výstupy nesú všetky hlasy. Výstupy hlasov pridávajú samostatné trasy.](/screenshots/settings-midi.png)

## Windows: virtuálne porty s loopMIDI {#loopmidi}

Windows nemá vstavaný spôsob, ako si aplikácie môžu posielať MIDI. [loopMIDI](https://www.tobias-erichsen.de/software/loopmidi.html), bezplatný nástroj od Tobiasa Erichsena, vytvára virtuálne MIDI porty, do ktorých môže ktorákoľvek aplikácia posielať alebo z nich prijímať.

1. Stiahnite a nainštalujte loopMIDI a potom ho otvorte.
2. Zadajte názov portu, napríklad `PUNCHER out`, a stlačte **+**.
3. Znova načítajte PUNCHER alebo znova otvorte **Nastavenia → MIDI**. Port sa objaví v častiach **Výstupy** a **Vstupy**.
4. V aplikácii PUNCHER ho zaškrtnite v časti **Výstupy** a v DAW ho zvoľte ako MIDI vstup.

Aby jeho porty existovali, loopMIDI musí bežať. Ak ho používate často, zapnite jeho možnosť spúšťania spolu s Windows.

## macOS: Nastavenie MIDI audia {#macos}

Mac spravuje MIDI zariadenia v apke **Nastavenie MIDI audia** (Audio MIDI Setup), ktorú nájdete v **Aplikácie → Utility**. Pripojené zariadenia uvidíte cez **Okno → Zobraziť MIDI štúdio**. Príručka od Apple vysvetľuje, ako [nastaviť MIDI zariadenia](https://support.apple.com/guide/audio-midi-setup/set-up-midi-devices-ams875bae1e0/mac).

Ak chcete posielať MIDI do inej aplikácie na tom istom Macu, použite vstavaný **Ovládač IAC**:

1. V MIDI štúdiu dvakrát kliknite na **Ovládač IAC**.
2. Zaškrtnite **Zariadenie je online**. Ak chcete samostatné trasy, pridajte ďalšie porty tlačidlom **+**.
3. Znova načítajte PUNCHER. Porty IAC sa objavia v častiach **Výstupy** a **Vstupy** v okne **Nastavenia → MIDI**.

## Safari {#safari}

Safari nepodporuje Web MIDI. Ak chcete v Safari používať MIDI zariadenia, nainštalujte si [rozšírenie Safari WebMIDI](https://triglavmodular.hu/mods/safari-webmidi/) od tretej strany a povoľte ho na tejto stránke. Bez neho je k dispozícii iba vstavaný syntetizátor. Edge, Chrome, Opera a Firefox podporujú Web MIDI priamo; pozrite si [Podpora prehliadačov](/docs/introduction#browser-support).

## Príjem nôt a kontrolérov {#midi-input}

Zaškrtnite svoje klávesy v časti **Vstupy**. Zapnúť môžete aj viac vstupov. V časti **Vstupný filter** vyberte kanály, rozsah nôt, transpozíciu a CC. Potom postupujte podľa návodu [Nahrajte svoju hru](/docs/recording).

Ak prehliadač prístup zablokuje, povoľte MIDI zariadenia v povoleniach stránky v prehliadači a v aplikácii PUNCHER stlačte **Skúsiť znova**.

## MIDI hodiny {#clock}

PUNCHER dokáže posielať MIDI hodiny, štart a stop na každý zaškrtnutý výstup. Pozastavenie pošle stop a pokračovanie v prehrávaní pošle continue. Hodiny posielajú 24 tikov na dobu. Vypnúť to môžete v časti **Nastavenia → MIDI**.

Dokáže tiež preberať **tempo** z hodín prijatých na zapnutom vstupe. Prichádzajúce správy štart a stop sa ignorujú: prehrávanie aplikácie PUNCHER stále ovládate vy.
