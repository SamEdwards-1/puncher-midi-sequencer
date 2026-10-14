---
title: Nahrajte svoju hru
group: Súbory a nahrávanie
description: Vyplňte kroky z MIDI klávesov a zachyťte pohyby kontrolérov ako obálky.
order: 12
---

## Nahrávanie nôt {#record-notes}

1. Zapnite klaviatúru cez **Nastavenia → MIDI → Vstupy**.
2. Nastavte **Noty na krok**.
3. Vyberte počiatočný krok, potom zapnite **Nahrávať**. Začne na vybranom; výber ďalšieho presunie cieľ.
4. Hrajte akordy alebo noty po jednej.

Cieľ postúpi až po naplnení limitu. Opakovaná klávesa nepridá kópiu. So stupnicou sa vstup upravuje podľa **Prispôsobenia nahrávania** sekvencera.

## Nahrávanie pohybov kontrolérov {#record-controllers}

Otáčaním MIDI gombíka počas nahrávania zachytíte obálku CC. Počas prehrávania sa správy časujú podľa znejúceho kroku. Keď je prehrávanie zastavené, rozložia sa po nahrávanom kroku v poradí, v akom prišli.

Neskoršia zmena rýchlosti zachová časovanie obálky: kratšie kroky zahrajú časť, ktorá sa zmestí, a dlhšie podržia poslednú hodnotu. Správy režimu kanála, výber banky (bank select) a zadávanie dát RPN/NRPN sa nenahrávajú.

## Ukončenie záberu {#finish-a-take}

Po skončení vypnite **Nahrávať**. Záber ukončí aj stlačenie Prehrať, založenie nového patchu, otvorenie alebo uloženie patchu, vyprázdnenie kroku či import MIDI. Celý záber sa vráti jedným krokom späť.

Ak nič neprichádza, skontrolujte zapnutý vstup a jeho filtre kanálov, nôt a CC skôr, než skúsite ďalší záber.
