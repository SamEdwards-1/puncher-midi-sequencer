---
title: Patche a import MIDI
group: Súbory a nahrávanie
description: Uchovajte si upraviteľný patch alebo použite existujúci súbor MIDI ako materiál pre sekvenciu.
order: 13
---

## Uloženie upraviteľného patchu {#patch-files}

**Súbor → Uložiť** zapíše súbor `.midiseq.json`. V Chrome a Edge môže uloženie zapísať späť do súboru, ktorý ste otvorili; ostatné prehliadače stiahnu kópiu. **Uložiť ako** vytvorí samostatný súbor.

Prehliadač každých desať sekúnd uloží pracovnú kópiu. Nový, Otvoriť aj zatvorenie karty upozornia na neuložené zmeny. Čokoľvek si chcete ponechať mimo tohto prehliadača, uložte do súboru patchu.

## Import MIDI do krokov {#import-midi}

Zvoľte **Súbor → Importovať MIDI…**. Vyberte stopy a CC, potom nastavte počiatočný krok a počet nôt na krok. Ťahaním pravítka náhľadu priblížite alebo posuniete zobrazenie, alebo použite tlačidlá priblíženia nad klávesmi; úchytmi rozsahu alebo ovládačmi **Začiatočný takt** a **Koncový takt** vedľa voľby **Prichytiť** vyberiete úsek, ktorý sa má importovať.

Noty vstupujú do krokov v poradí podľa času začiatku. Akordy sa zoradia odspodu nahor a každá klávesa sa v kroku uloží iba raz. Dĺžky nôt neurčujú, ako výsledná sekvencia hrá: to robia sekvencér a hlasy.

![Náhľad ukazuje, ktoré noty vstúpia do ktorého kroku a ktoré presahujú mriežku.](/screenshots/import-midi.png)

## Filtrovanie a prispôsobenie materiálu {#filter-and-fit}

Zvoľte kanály, rozsah nôt, transpozíciu, minimálnu velocity a CC. Filter vychádza z nastavení vášho MIDI vstupu, no zmeny tu platia iba pre tento import. Zvoľte stupnicu a pre noty mimo stupnice možnosť Nahor, Nadol, Vynechať alebo Ignorovať.

Sivé noty sú odfiltrované. Červené noty sa do mriežky nezmestia. **Opakovať, kým sa mriežka nezaplní** zopakuje zvolený úsek. Môžete tiež prevziať tempo súboru.

## Čo import nahradí {#what-changes}

Vyplnené kroky nahradia svoj predchádzajúci obsah. Zvolený počet nôt sa stane hodnotou **Noty kroku** a zvolená stupnica stupnicou patchu. Rýchlosť sekvencéra ostane nezmenená. Z CC sa stanú schodovité obálky.

Jedno Späť obnoví stav pred importom. Predvolené možnosti importu nastavíte v časti **Nastavenia → Import MIDI**.
