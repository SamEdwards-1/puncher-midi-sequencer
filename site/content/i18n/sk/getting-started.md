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

Otvorte **Nastavenia → MIDI** a v časti Výstupy zaškrtnite **Vstavaný syntetizátor**. Počkajte, kým sa SoundFont načíta. Kliknutím na **1** na začiatku riadka hlasu 1 otvorte jeho kartu a v lište nad ňou zvoľte **Nástroj**.

Ak chcete namiesto toho posielať MIDI do DAW alebo hardvéru, postupujte podľa návodu [Pripojenie MIDI](/docs/midi).

![Zapnite vstavaný syntetizátor a sekvenciu budete počuť priamo v prehliadači.](/screenshots/settings-midi.png)

## 2. Zadajte akord {#enter-a-chord}

Zvoľte **Súbor → Nový**, aby ste mali prázdny patch, a potom v mriežke kliknite na **krok 1**. V editore kroku pridajte tlačidlom **+ Pridať notu** tri noty a nastavte ich na **C3**, **E3** a **G3**. Názvy nôt môžete do polí písať.

Nastavte v sekvencéri **Veľkosť** na **4**, **Rýchlosť** na **1 takt** a v poli **Slučka** zvoľte **Nahraté**. Nahratá slučka končí posledným krokom, ktorý obsahuje noty, CC alebo pomlčku. Keď je vyplnený iba krok 1, tento akord sa opakuje.

![Editor kroku zobrazuje noty vybraného kroku. Tento príklad ukazuje akord so štyrmi notami a pravidlo skoku.](/screenshots/step-editor.png)

## 3. Dajte mu rytmus {#give-it-a-rhythm}

Na karte **Hlas 1** zapnite prepínač **Zapnutý**, nastavte **Rýchlosť** na **1/8** a **Pravidlo** na **Nahor**. Zapnite niekoľko bodiek v jeho riadku vzoru pod editorom kroku. Ostatné hlasy zatiaľ vypnite, aby ste tento počuli zreteľne.

Stlačte **Prehrať**. Hlas strieda C, E a G vždy, keď príde na rad aktívna bodka jeho vzoru. Kliknutím na bodku ju stíšite; ďalším kliknutím notu vrátite. Zmeňte rýchlosť hlasu počas hrania a budete počuť, ako sa vzor zrýchli alebo spomalí.

## 4. Pridajte druhý hlas {#add-a-second-voice}

Zapnite **Hlas 2**. Zvoľte pravidlo **Najnižšia**, nastavte jeho rýchlosť na **1/4** (štvrťová nota) a znížte jeho výšku ovládačom **Transpozícia** tohto hlasu. Dajte mu iný nástroj a riedky vzor.

Hlas 1 teraz hrá arpeggio, zatiaľ čo hlas 2 sa vracia k spodnej note. Oba čítajú ten istý krok. Pridajte noty do krokov 2–4 a budete počuť, ako hlasy sledujú akordový postup.

## 5. Uložte patch {#save-your-patch}

Zvoľte **Súbor → Uložiť** a zapíšte patch `.midiseq.json`. Uchová kroky, nastavenia hlasov, vzory aj moduláciu. Keď chcete hotové prevedenie, ktoré prenesiete do inej aplikácie, použite [Export MIDI alebo zvuku](/docs/export).

Prehliadač si uchováva aj pracovnú kópiu, ale uložený patch je kópia, ktorú si môžete ponechať, presunúť a znova otvoriť.
