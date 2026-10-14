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

Vyberte **Súbor → Importovať MIDI…**, stopy, CC, počiatočný krok a počet nôt na krok. Pravítko náhľadu ťahajte pre priblíženie či posun alebo použite tlačidlá nad klávesmi. Rozsah vyberte úchytmi alebo políčkami **Začiatočný takt / Koncový takt** vedľa **Prichytávania**.

Noty vstupujú podľa začiatku, akordy od najnižšej a každá klávesa len raz na krok. Pôvodná dĺžka neurčuje prehrávanie; to robia sekvencer a hlasy.

![Náhľad MIDI importu s vybranými stopami a rozsahom.](/screenshots/import-midi.png)

## Filtrovanie a prispôsobenie materiálu {#filter-and-fit}

Zvoľte kanály, rozsah nôt, transpozíciu, minimálnu velocity a CC. Filter vychádza z nastavení vášho MIDI vstupu, no zmeny tu platia iba pre tento import. Zvoľte stupnicu a pre noty mimo stupnice možnosť Nahor, Nadol, Vynechať alebo Ignorovať.

Sivé noty sú odfiltrované. Červené noty sa do mriežky nezmestia. **Opakovať, kým sa mriežka nezaplní** zopakuje zvolený úsek. Môžete tiež prevziať tempo súboru.

## Čo import nahradí {#what-changes}

Vyplnené kroky nahradia pôvodný obsah. Počet nôt sa stane **Noty na krok**, stupnica stupnicou patchu. Tempo krokov zostáva. CC sa zmenia na stupňovité obálky.

Jedno Späť obnoví stav. Predvoľby sú v **Nastavenia → MIDI import**.
