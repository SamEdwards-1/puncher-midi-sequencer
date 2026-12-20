---
title: Nahrajte svoju hru
group: Súbory a nahrávanie
description: Vyplňte kroky z MIDI klávesov a zachyťte pohyby kontrolérov ako obálky.
order: 12
---

## Nahrávanie nôt {#record-notes}

1. Svoje klávesy zapnite v časti **Nastavenia → MIDI → Vstupy**.
2. Nastavte **Noty kroku** na počet nôt, ktorý má mať každý krok.
3. Vyberte počiatočný krok a potom zapnite **Nahrávať**. Záber začne na vybranom kroku; iný krok ho presunie.
4. Zahrajte akord alebo zadávajte noty po jednej.

Cieľ sa posunie, až keď krok dosiahne svoj limit nôt. Opakované stlačenie klávesy, ktorá už v kroku je, ďalšiu kópiu nepridá. Keď je vybraná stupnica, nahraté noty sa jej prispôsobia podľa nastavenia **Pri nahrávaní** v sekvencéri.

## Nahrávanie pohybov kontrolérov {#record-controllers}

Otáčaním MIDI gombíka počas nahrávania zachytíte obálku CC. Počas prehrávania sa správy časujú podľa znejúceho kroku. Keď je prehrávanie zastavené, rozložia sa po nahrávanom kroku v poradí, v akom prišli.

Neskoršia zmena rýchlosti zachová časovanie obálky: kratšie kroky zahrajú časť, ktorá sa zmestí, a dlhšie podržia poslednú hodnotu. Správy režimu kanála, výber banky (bank select) a zadávanie dát RPN/NRPN sa nenahrávajú.

## Ukončenie záberu {#finish-a-take}

Po skončení vypnite **Nahrávať**. Záber ukončí aj stlačenie Prehrať, založenie nového patchu, otvorenie alebo uloženie patchu, vyprázdnenie kroku či import MIDI. Celý záber sa vráti jedným krokom späť.

Ak nič neprichádza, skontrolujte zapnutý vstup a jeho filtre kanálov, nôt a CC skôr, než skúsite ďalší záber.
