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

Trvanie určí tempo kroku pri jeho začiatku. Hlasy sledujú obálky priebežne. Veľkosť, smer a slučka sa čítajú z odchádzajúceho kroku pri prechode. **Synchronizácia hlasov** sa číta na začiatku: Off/On rozhodne o reštarte. Zmeny veľkosti a počtu nôt uložený obsah zachovajú.

**Hold, Sync, Flip, Transpose** majú obálky Off/On cez ozubené kolieska. Hold a Flip sa čítajú na konci, Sync na začiatku, Transpose pri každej note. Rovnaké kolieska sú pri ukázaní na malé ikony v hlavičke mriežky.

**Zapnutie** hlasu sa číta pri každom bode. Stlmenie a Sólo menia uloženú hodnotu pre kroky bez obálky. **Kanál** presunie nové noty na iný MIDI kanál. **Nástroj** pri zmene pošle syntetizátoru program pred ďalšou notou a bez obálky sa vráti; MIDI export tieto správy obsahuje.

**Stupnica** má kolieska pre toniku a typ. Samotná tonika zachová typ. Staré patche zachovajú pôvodný rozsah názvov stupníc.

## Modulácia jedného bodu {#dot-options}

Kliknite na bod, alebo pravým bez jeho zmeny. **Artikulácia, Ratchet, Pravdepodobnosť, Podmienka** ukážu koliesko pri ukázaní: vlastný CC pre túto možnosť tohto bodu tohto hlasu. Čítajú sa pri každej návšteve.

**Akcent a Dynamika** koliesko nemajú; nastavte ich na bode alebo v [karte dynamiky](/docs/envelopes#velocity). Staré modulácie sa odstránia, obálky zostanú ako obyčajné CC.

Modulácia patrí pozícii. Posun, výmena ani vloženie bodov ju nepremiestni.

## Modulácia rytmu {#rhythm}

V [Predvoľbách](/docs/voices#rhythm-presets) majú **Predvoľba, Údery, Dĺžka, Otočenie, Tempo bodov** kolieska. Predvoľba ho má na konci riadka pod myšou či klávesnicou, vždy to isté. Prechádza zoznamom až po [vlastné](/docs/voices#custom-presets). Prvá hodnota **Ako nakreslené** hrá pôvodné body. Nový rozsah ide od nej po poslednú predvoľbu. Od/Do ponúka vlastné; vymazaná hrá pôvodné body.

Údery, Dĺžka, Otočenie sú euklidovské a tak sa volajú aj obálky. Euklidovská dĺžka prekreslí body i počet, nie je to samotná dĺžka **Vzoru**.

Nakreslené body zostávajú. Bez obálky či pri hodnote zhodnej s aktuálnou predvoľbou alebo euklidovským rytmom sa hrajú aj s ručnými úpravami. Mení ich len iná hodnota.

## Automatizácia vzoru {#pattern-automation}

Obálka predvoľby ovplyvní len prekrývanú časť. Bod číta hodnotu pri svojom začiatku; iná predvoľba dodá bod na rovnakej pozícii, opakovaná cez celý vzor. **Ako nakreslené** alebo aktuálna predvoľba zachová body. Prechod na protidoby v polovici zmení iba druhú polovicu.

Obálka platí jeden obeh od začiatku kroku: počiatočná dĺžka × tempo bodov. Zvyšok dlhšieho kroku hrá úvodnú hodnotu.

Menia sa len body. Dĺžka **Vzoru**, tempo a pravidlo zostanú vlastné a majú samostatné kolieska. Počas modulácie predvoľby je tempo v paneli vypnuté; použite koliesko v páse hlasu.

## Euklidovská automatizácia {#euclidean-automation}

Údery, Dĺžka a Otočenie sa čítajú na začiatku a platia celý krok. Odlišné hodnoty zapnú či vypnú body, ostatné možnosti zostanú. Ak je modulovaná aj dĺžka Vzoru, má posledné slovo.

Predvoľba a euklidovské hodnoty sa nemodulujú súčasne. Druhá skupina koliesok je vypnutá a panel vysvetlí prečo. Starý patch s oboma ponechá Predvoľbu; ostatné väzby odstráni, CC obálky nechá.

Pri hraní panel zobrazuje hodnoty kroku farbou obálky. Body na karte zostávajú nakreslené.

## Posielanie CC modulácie {#external-ccs}

Modulačné obálky posielajú aj svoje správy MIDI CC, pokiaľ nie je vypnuté **Nastavenia → MIDI → Posielať CC modulácie**. Vypnite to, ak by kontrolér nechcene menil externý nástroj. Export MIDI má samostatnú voľbu **CC modulácie**.
