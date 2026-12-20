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

Dĺžku kroku určuje rýchlosť sekvencéra v momente, keď krok začne. Hlasy sledujú svoje obálky počas hrania. Veľkosť, Smer a Slučka sa pri každom prechode čítajú z odchádzajúceho kroku. **Synchr. hlasy** sa číta na začiatku každého kroku, takže hodnota Vypnuté/Zapnuté jeho obálky na začiatku kroku rozhodne, či sa tam hlasy spustia odznova. Zmeny nastavení Veľkosť alebo Noty kroku zachovajú uložené kroky a noty pod nimi.

Aj **Držať**, **Sync**, **Otočiť** a **Transponovať** prijímajú moduláciu cez ozubené kolieska svojich akčných tlačidiel. Ich obálky používajú hodnoty Vypnuté a Zapnuté. Držať a Otočiť sa čítajú na konci kroku, Sync pri vstupe do kroku a Transponovať pri každej note.

Prepínač **Zapnutý** hlasu má tiež ozubené koliesko s hodnotami Vypnuté a Zapnuté, takže obálka môže na vybraných krokoch hlas stlmiť alebo zapojiť. Číta sa pri každej bodke hlasu. Stlmenie a sólo menia uloženú hodnotu, ktorú si ponechajú kroky bez obálky.

Aj **Kanál** a **Nástroj** hlasu majú ozubené kolieska. Modulovaný kanál presunie noty hlasu na iný MIDI kanál, keď začnú znieť. Modulovaný nástroj pošle vstavanému syntetizátoru zmenu programu pred ďalšou notou hlasu vždy, keď sa nástroj zmení, a na krokoch bez obálky sa prepne späť. Exporty MIDI tieto zmeny programu obsahujú.

**Stupnica** sekvencéra má dve ozubené kolieska, jedno na tonike a jedno na stupnici, takže obálka môže posúvať tóninu, stupnicu alebo oboje. Samotná tonika ponecháva stupnicu, akú má patch. Patche uložené pred týmto rozdelením si ponechajú rozsah názvov stupníc svojej modulácie stupnice.

Malé ikony **Držať**, **Sync**, **Otočiť** a **Transponovať** v záhlaví mriežky ukazujú po nabehnutí ukazovateľom tie isté ozubené kolieska ako tlačidlá pod mriežkou.

## Modulácia jednej bodky {#dot-options}

Kliknite na bodku, alebo na ňu kliknite pravým tlačidlom, aby zostala, ako je, a pod bodkami jej hlasu sa otvoria jej možnosti. **Artikulácia**, **Ratchet**, **Šanca** a **Podmienka** majú každá ozubené koliesko, ktoré sa zobrazí, keď nad ovládač nabehnete ukazovateľom, a viaže túto možnosť tejto bodky v tomto hlase na vlastné CC. Možnosti bodky sa čítajú vždy, keď k nej hlas dôjde.

**Akcent** a **Dynamika** bodky ozubené koliesko nemajú: nastavte ich na bodke alebo ich nakreslite na [karte Dynamika](/docs/envelopes#velocity) hlasu. Patche uložené s moduláciou ktoréhokoľvek z nich sa otvoria bez nej a ich obálky ostanú ako bežné CC.

Modulácia bodky patrí k miestu bodky vo vzore. Posúvanie, výmena či vkladanie bodiek ju nepresunie.

## Modulácia rytmu hlasu {#rhythm}

V [Predvoľbách](/docs/voices#rhythm-presets) hlasu majú **Predvoľba**, **Údery**, **Dĺžka**, **Otočenie** a **Rýchlosť** každá ozubené koliesko. Koliesko Predvoľby je na konci riadka, nad ktorým je ukazovateľ v zozname, alebo riadka rozsvieteného klávesmi, a na každom riadku je to to isté koliesko. Prechádza predvoľbami v poradí zoznamu, tak ako modulácia ponuky prechádza svoje možnosti, a končí [vašimi vlastnými](/docs/voices#custom-presets) v časti Vlastný. Jej prvá hodnota, **Ako nakreslené**, sú vlastné bodky hlasu. Nová modulácia Predvoľby ide od Ako nakreslené po poslednú predvoľbu v zozname. Jej polia **Od** a **Do** ponúkajú predvoľby, ktoré ste uložili, a predvoľba odstránená po vašom výbere zahrá bodky tak, ako sú nakreslené. Údery, Dĺžka a Otočenie patria k euklidovskému rytmu a ich obálky sa volajú **Euklidovské údery**, **Euklidovská dĺžka** a **Euklidovské otočenie**. Euklidovská dĺžka nie je **Vzor** hlasu: bodky aj prekresľuje, nielen nastavuje, koľko ich hrá.

Bodky, ktoré nakreslíte, ostávajú vlastné hlasu. Krok bez obálky ich zahrá tak, ako sú nakreslené, aj s ručnými úpravami, a rovnako aj krok, ktorého obálka drží hodnotu, akú bodky už majú: predvoľbu, ktorej zodpovedajú, alebo údery, dĺžku a otočenie, ako sa čítajú. Zmení ich len iná hodnota.

## Automatizácia vzoru {#pattern-automation}

Obálka Predvoľby mení len tú časť vzoru, ktorú prekrýva. Každá bodka číta obálku tam, kde bodka začína. Bodka, ktorá začne, kým obálka drží inú predvoľbu, zahrá bodku tejto predvoľby na tom istom mieste, pričom bodky predvoľby sa opakujú cez bodky hlasu. Bodka, ktorá začne, kým drží **Ako nakreslené** alebo predvoľbu, akou bodky už sú, zahrá tak, ako ste ju nakreslili. Obálka, ktorá v polovici kroku prepne na Offbeats, teda zmení len bodky v druhej polovici.

Obálka platí pre jednu slučku vzoru hlasu od začiatku kroku: dĺžka jeho vzoru krát jeho rýchlosť, ako krok začína. Dlhší krok zahrá zvyšok svojich bodiek na počiatočnej hodnote obálky, takže automatizácia sa vráti tam, kde začala, keď sa vzor otočí.

Automatizácia vzoru mení len bodky. **Vzor** hlasu (dĺžka), **Rýchlosť** a **Pravidlo** ostávajú jeho vlastné a každé má vlastné ozubené koliesko. V paneli Predvoľby je koliesko Rýchlosti vypnuté, kým je Predvoľba modulovaná; použite koliesko na Rýchlosti v lište hlasu.

## Euklidovská automatizácia {#euclidean-automation}

Údery, Dĺžka a Otočenie sa čítajú na začiatku kroku a držia po celý krok. Krok, ktorého hodnoty sa líšia, zapína a vypína bodky podľa daného euklidovského rytmu a každá bodka si ponechá ostatné možnosti. Krok, ktorý riadi aj dĺžku Vzoru hlasu, má posledné slovo.

Vzor hlasu automatizuje buď Predvoľba, alebo Údery, Dĺžka a Otočenie, nie obe naraz. Kým je Predvoľba modulovaná, kolieska Úderov, Dĺžky a Otočenia sú vypnuté, a kým je modulované čokoľvek z nich, koliesko Predvoľby je vypnuté. Panel pod zoznamom povie prečo. Patch uložený pred týmto pravidlom, v ktorom boli modulované obe, si ponechá moduláciu Predvoľby; ostatné zaniknú a ich obálky ostanú ako bežné CC.

Počas prehrávania panel ukazuje predvoľbu a hodnoty kroku vo farbe obálky. Bodky na karte ostávajú tie, ktoré ste nakreslili.

## Posielanie CC modulácie {#external-ccs}

Modulačné obálky posielajú aj svoje správy MIDI CC, pokiaľ nie je vypnuté **Nastavenia → MIDI → Posielať CC modulácie**. Vypnite to, ak by kontrolér nechcene menil externý nástroj. Export MIDI má samostatnú voľbu **CC modulácie**.
