---
title: Vaša prvá sekvencia
group: Začíname
description: Nastavte zvuk, zadajte akord a nechajte štyri hlasy, aby ho zahrali každý po svojom.
order: 2
---

## Skôr než začnete {#before-you-start}

Otvorte PUNCHER v prehliadači, ktorý [podporuje Web MIDI](/docs/introduction#browser-support), napríklad v Chrome, Edge, Opere alebo Firefoxe. Vstavaný syntetizátor môžete používať aj bez MIDI klávesov či externého nástroja. Keď ho prvýkrát zapnete, aplikácia stiahne SoundFont a uloží ho vo vašom prehliadači.

PUNCHER má dve časové roviny, na ktoré treba myslieť: sekvencér sa posúva po **krokoch**, zatiaľ čo každý **hlas** hrá noty z aktuálneho kroku vlastnou rýchlosťou. Krok môže obsahovať najviac štyri noty. Tieto noty sú materiál; hlasy rozhodujú, ako ho zahrajú.

## 1. Vyberte zvuk {#choose-a-sound}

V **Nastavenia → MIDI → Výstupy** zapnite **Vstavaný syntetizátor** a počkajte na SoundFont. Kliknite na **1** na začiatku dráhy hlasu 1 a v hornom páse karty vyberte **Nástroj**.

Pre DAW alebo hardvér čítajte [Pripojenie MIDI](/docs/midi).

![Zapnite vstavaný syntetizátor pre zvuk v prehliadači.](/screenshots/settings-midi.png)

## 2. Zadajte akord {#enter-a-chord}

Zvoľte **Súbor → Nový**, aby ste mali prázdny patch, a potom v mriežke kliknite na **krok 1**. V editore kroku pridajte tlačidlom **+ Pridať notu** tri noty a nastavte ich na **C3**, **E3** a **G3**. Názvy nôt môžete do polí písať.

Nastavte v sekvencéri **Veľkosť** na **4**, **Rýchlosť** na **1 takt** a v poli **Slučka** zvoľte **Nahraté**. Nahratá slučka končí posledným krokom, ktorý obsahuje noty, CC alebo pomlčku. Keď je vyplnený iba krok 1, tento akord sa opakuje.

![Editor kroku zobrazuje noty vybraného kroku. Tento príklad ukazuje akord so štyrmi notami a pravidlo skoku.](/screenshots/step-editor.png)

## 3. Vytvorte rytmus {#give-it-a-rhythm}

Otvorte **hlas 1**, zapnite **Zapnutý**, nastavte **Pace** na **8th** a **Rule** na **Up**. Ostatné hlasy vypnite ich prepínačom, aby ste tento hlas počuli jasne.

Prvý klik bod vyberie, ďalší klik na vybraný bod ho zapne alebo vypne. Výber iného bodu nemení rytmus. Spustite **Prehrať**: hlas hrá C, E a G na aktívnych bodoch. Zmenou tempa hlasu vzor zrýchlite alebo spomalíte. Pozri [Úprava vzoru](/docs/voices#pattern-dots).

## 4. Pridajte druhý hlas {#add-a-second-voice}

Zapnite **Hlas 2**. Zvoľte pravidlo **Najnižšia**, nastavte jeho rýchlosť na **1/4** (štvrťová nota) a znížte jeho výšku ovládačom **Transpozícia** tohto hlasu. Dajte mu iný nástroj a riedky vzor.

Hlas 1 teraz hrá arpeggio, zatiaľ čo hlas 2 sa vracia k spodnej note. Oba čítajú ten istý krok. Pridajte noty do krokov 2–4 a budete počuť, ako hlasy sledujú akordový postup.

## 5. Uložte patch {#save-your-patch}

Zvoľte **Súbor → Uložiť** a zapíšte patch `.midiseq.json`. Uchová kroky, nastavenia hlasov, vzory aj moduláciu. Keď chcete hotové prevedenie, ktoré prenesiete do inej aplikácie, použite [Export MIDI alebo zvuku](/docs/export).

Prehliadač si uchováva aj pracovnú kópiu, ale uložený patch je kópia, ktorú si môžete ponechať, presunúť a znova otvoriť.
