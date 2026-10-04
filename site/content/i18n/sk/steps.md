---
title: Kroky a mriežka
group: Tvorba sekvencie
description: Zadávajte noty, nastavte slučku a zvoľte, ako sekvencér prechádza mriežkou.
order: 5
---

## Výber kroku {#select-a-step}

Kliknutím na krúžok ho vyberiete a jeho noty sa zobrazia v editore. Keď je zapnutý **Odposluch kroku**, krok aj zaznie. Počas prehrávania kliknutie zaradí krok ako nasledujúci; počas nahrávania zmení cieľ nahrávania.

Odposluch kroku tiež zabezpečí, že editor sleduje prehrávanie. Vypnite ho, ak chcete mať počas behu sekvencie otvorený konkrétny krok.

![Vyplnené krúžky obsahujú materiál; farebné dvojice označujú skoky. Vybraný je krok 8.](/screenshots/grid.png)

## Úprava nôt {#notes}

Použite **+ Pridať notu** a potom názov noty napíšte alebo ho meňte po krokoch. `G#5` nastaví výšku aj oktávu; `D` ponechá existujúcu oktávu. Editor dokáže transponovať jednu notu alebo celý akord o poltón či oktávu. **Kopírovať**, **Prilepiť** a **Vyprázdniť** platia pre vybraný krok.

**Noty kroku** nastavujú limit aktívnych nôt, od 1 do 4. Keď ho znížite, nadbytočné noty sa zašednú a stíchnu, no neodstránia sa. **Orezať na limit** ich odstráni.

## Nastavenie trasy a časovania {#sequencer-settings}

| Ovládač | Správanie |
| --- | --- |
| Veľkosť | 1–64 krokov. Kroky za aktuálnou veľkosťou sa zachovajú. |
| Rýchlosť | Dĺžka každého kroku, od 16 taktov po 1/32 triolu. |
| Smer | Vpred, Vzad, striedavé smery, Náhodne alebo Náhodne+. |
| Náhodne+ | Zvolí iný krok, než aký práve zaznel. |
| Slučka: Nahraté | Končí posledným krokom s notami, CC alebo pomlčkou. |
| Slučka: Všetky | Zahŕňa celú mriežku. |
| Slučka: Vlastné | Končí na kroku zvolenom v poli Koniec slučky. |
| Synchr. hlasy | Na každom kroku spustí vzor každého hlasu od jeho prvej bodky. |

![Nastavenia sekvencéra riadia časovanie a trasu mriežky nezávisle od hlasov.](/screenshots/sequencer.png)
