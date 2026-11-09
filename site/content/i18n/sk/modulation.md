---
title: Modulácia
group: Tvarovanie prednesu
description: Použite obálku kroku na zmenu nastavení hlasov, nastavení sekvencéra alebo akcií pri hraní.
order: 10
---

## Prepojenie obálky s nastavením {#bind-a-setting}

Podržte ukazovateľ nad názvom nastavenia a kliknite na jeho **ozubené koliesko**. Zvoľte CC a rozsah hodnôt, ktorý má pokryť, a stlačte **Modulovať**. PUNCHER navrhne nepoužité, nedefinované číslo MIDI kontroléra. Dve nastavenia nemôžu zdieľať jedno CC.

Obálka sa otvorí na vybranom kroku na aktuálnej hodnote nastavenia. Nakreslite zmenu a moduláciu budete počuť. Jej zvislá os ukazuje skutočné hodnoty nastavenia, napríklad rýchlosti nôt alebo pravidlá, a nie surové čísla CC. **Od** je spodný koniec rozsahu a **Do** horný, takže čiara obálky stúpa, keď hodnota rastie. Dlhšia rýchlosť sa počíta ako vyššia, takže 1/16 je pod 1 taktom.

![Rýchlosť hlasu 1 riadi obálka CC s rozsahom od tridsaťdvojinových po osminové noty.](/screenshots/modulation.png)

## Základné hodnoty a hodnoty pri prehrávaní {#base-values}

Krok s prepojenou obálkou CC riadi nastavenie. Krok bez nej použije uloženú hodnotu poľa. Počas prehrávania pole zobrazuje hodnotu obálky vo farbe obálky. Uloženú hodnotu uvidíte a zmeníte, keď nad pole podržíte ukazovateľ alebo ho začnete upravovať.

Ďalším kliknutím na ozubené koliesko zmeníte priradenie, nájdete ovplyvnené kroky alebo prepojenie odstránite. Po odstránení prepojenia ostanú obálky ako bežné CC.

## Kedy sa zmeny prejavia {#timing}

Trvanie kroku určuje **Tempo kroku** pri jeho začiatku. **Synchronizácia hlasov** číta Zap/Vyp pri vstupe. **Noty na krok** mení aktívny limit bez odstránenia uložených nôt. Nastavenia hlasov sledujú obálky počas hrania.

Akcie **Hold**, **Sync**, **Flip** a **Transpose** prijímajú Zap/Vyp cez kolieska vrátane malých ikon nad mriežkou. Hold a Flip sa čítajú na konci kroku, Sync pri vstupe a Transpose pri každej note. Hold zapnutý na konci môže krok opakovať.

**Zapnutý** je uložený prepínač na začiatku nástrojov patternu nad bodkami. Jeho ozubené koliesko pripája CC automatizáciu, ktorá sa číta pri každej bodke.

Modulácia **Zapnutý** sa číta pri každom bode. Prepínač Zapnutý mení uloženú hodnotu; **Sólo** je nezávislé oddelenie počúvania bez kolieska automatizácie. **Kanál** mení kanál nových nôt. **Nástroj** pri zmene odošle zmenu programu pred ďalšou notou a na kroku bez obálky sa vráti k uloženému nástroju. Export MIDI tieto zmeny obsahuje.

**Veľkosť**, **Smer**, **Slučka**, **Stupnica**, tónika, **Transpozícia** a prispôsobenie pri nahrávaní v sekvenceri sa nedajú modulovať. Staršie patche pri načítaní stratia tieto väzby, ale obálky zostanú obyčajnými CC. Transpozícia a prispôsobenie stupnici každého hlasu sa naďalej modulovať dajú.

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
