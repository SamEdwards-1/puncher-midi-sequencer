---
title: Modulácia
group: Tvarovanie prednesu
description: Použite obálku kroku na zmenu nastavení hlasov, nastavení sekvencéra alebo akcií pri hraní.
order: 10
---

## Prepojenie obálky s nastavením {#bind-a-setting}

Podržte ukazovateľ nad názvom nastavenia a kliknite na jeho **ozubené koliesko**. Zvoľte CC a rozsah hodnôt, ktorý má pokryť, a stlačte **Modulovať**. PUNCHER navrhne nepoužité, nedefinované číslo MIDI kontroléra. Dve nastavenia nemôžu zdieľať jedno CC.

Obálka sa otvorí na vybranom kroku na aktuálnej hodnote nastavenia. Nakreslite zmenu a moduláciu budete počuť. Jej zvislá os ukazuje skutočné hodnoty nastavenia, napríklad rýchlosti nôt alebo pravidlá, a nie surové čísla CC.

![Rýchlosť hlasu 1 riadi obálka CC s rozsahom od osminových po tridsaťdvojinové noty.](/screenshots/modulation.png)

## Základné hodnoty a hodnoty pri prehrávaní {#base-values}

Krok s prepojenou obálkou CC riadi nastavenie. Krok bez nej použije uloženú hodnotu poľa. Počas prehrávania pole zobrazuje hodnotu obálky vo farbe obálky. Uloženú hodnotu uvidíte a zmeníte, keď nad pole podržíte ukazovateľ alebo ho začnete upravovať.

Ďalším kliknutím na ozubené koliesko zmeníte priradenie, nájdete ovplyvnené kroky alebo prepojenie odstránite. Po odstránení prepojenia ostanú obálky ako bežné CC.

## Kedy sa zmeny prejavia {#timing}

Dĺžku kroku určuje rýchlosť sekvencéra v momente, keď krok začne. Hlasy sledujú svoje obálky počas hrania. Veľkosť, Smer a Slučka sa pri každom prechode čítajú z odchádzajúceho kroku. Zmeny nastavení Veľkosť alebo Noty kroku zachovajú uložené kroky a noty pod nimi.

Aj **Držať**, **Sync**, **Otočiť** a **Transponovať** prijímajú moduláciu cez ozubené kolieska svojich akčných tlačidiel. Ich obálky používajú hodnoty Vypnuté a Zapnuté. Držať a Otočiť sa čítajú na konci kroku, Sync pri vstupe do kroku a Transponovať pri každej note.

## Posielanie CC modulácie {#external-ccs}

Modulačné obálky posielajú aj svoje správy MIDI CC, pokiaľ nie je vypnuté **Nastavenia → MIDI → Posielať CC modulácie**. Vypnite to, ak by kontrolér nechcene menil externý nástroj. Export MIDI má samostatnú voľbu **CC modulácie**.
