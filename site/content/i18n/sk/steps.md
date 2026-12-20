---
title: Kroky a mriežka
group: Tvorba sekvencie
description: Zadávajte noty, nastavte slučku a zvoľte, ako sekvencér prechádza mriežkou.
order: 5
---

## Výber kroku {#select-a-step}

Kliknutím na krok ho vyberiete a jeho noty sa zobrazia v editore. Keď je zapnutý **Odposluch kroku**, krok aj zaznie. Počas prehrávania kliknutie na krok, v ktorom niečo je, zaradí tento krok ako nasledujúci, a kliknutie na prázdny krok ho iba vyberie; počas nahrávania kliknutie zmení cieľ nahrávania. Na počítači sedí úplne vpravo v riadku sekvencéra kópia vybraného kroku: kliknutím na ňu krok znova započujete, aj keď je mriežka vyskrolovaná z dohľadu.

Odposluch kroku tiež zabezpečí, že editor sleduje prehrávanie. Vypnite ho, ak chcete mať počas behu sekvencie otvorený konkrétny krok.

![Vyplnené kroky obsahujú materiál; farebné dvojice označujú skoky. Vybraný je krok 8.](/screenshots/grid.png)

## Výber viacerých krokov {#select-several}

Podržte **Shift** a kliknite na krok: vyberie sa každý krok od vybraného po tento. Alebo okolo krokov potiahnite obdĺžnik, začnite v priestore medzi nimi alebo okolo nich; samotný krok ho začať nemôže, pretože vytiahnutie kroku z prehliadača ho exportuje ako MIDI. Editor naďalej ukazuje prvý vybraný krok.

Pravým kliknutím na krok, alebo dlhým stlačením na dotykovej obrazovke, otvoríte ponuku kroku. Skupina je to, na čo pôsobia ponuka kroku, **Kopírovať**, **Prilepiť** a **Vyprázdniť**, rovnako ako **Ctrl + C** a **Ctrl + V**. Pravým kliknutím na krok v skupine ho ponecháte vybraný; pravým kliknutím na krok mimo skupiny vyberiete iba tento krok.

- **Kopírovať** vezme kroky v poradí sekvencie. **Prilepiť** vloží skopírovanú skupinu na vybraný krok a kroky od neho ďalej posunie, aby sa uvoľnilo miesto; jeden skopírovaný krok naďalej nahradí krok, na ktorý ho prilepíte. Prilepené kroky sú potom vybrané.
- **Vložiť pred** a **Vložiť za** vytvoria toľko prázdnych krokov, koľko je vybraných.
- **Zmeniť na pomlčku** a **Preskočiť** nastavia stav každého kroku. Prázdny krok, ktorý nie je pomlčka, nemá čo kopírovať ani odstrániť, preto sú tieto dve voľby preň vypnuté.
- **Exportovať krok ako MIDI** zapíše krok, ktorý editor ukazuje, ako súbor MIDI, tak ako [Exportovať MIDI kroku](/docs/export).
- **Vyprázdniť** vyprázdni každý krok, pokiaľ nie je každý vybraný krok pomlčka, ktorá nemá čo vyprázdniť; **Odstrániť** ich odstráni všetky a zatvorí medzery.

Každá z týchto akcií sa vráti jedným krokom späť.

Kópie si skoky udržiavajú v súlade s kópiou. Skopírovaný krok, ktorý skákal na iný krok v skupine, skočí na kópiu tohto kroku a dostane vlastnú farbu skoku. Ten, ktorý skákal na krok mimo skupiny, naň skáče ďalej, a tento krok ukazuje ikonu cieľa za každý skok, ktorý k nemu vedie, v rade pri jeho dolnom okraji, zarovnanom doprava, vo farbe každého skoku.

Prázdny krok, pred ktorým aj za ktorým je krok s notami, sa zobrazí ako pomlčka s ikonou pomlčky namiesto čísla. Hrá sa tak ako predtým; mení sa len jeho vzhľad.

## Úprava nôt {#notes}

Hlavička editora kroku pomenúva vybraný krok a ukazuje jeho noty na prvý pohľad. Šípkou vľavo editor zbalíte na hlavičku alebo ho znova rozbalíte.

Použite **+ Pridať notu** a potom názov noty napíšte alebo ho meňte po krokoch. `G#5` nastaví výšku aj oktávu; `D` ponechá existujúcu oktávu. Editor dokáže transponovať jednu notu alebo celý akord o poltón či oktávu. **Kopírovať**, **Prilepiť** a **Vyprázdniť** platia pre vybraný krok.

**Noty kroku** nastavujú limit aktívnych nôt, od 1 do 4. Keď ho znížite, nadbytočné noty sa zašednú a stíchnu, no neodstránia sa. **Orezať na limit** ich odstráni.

## Nastavenie trasy a časovania {#sequencer-settings}

| Ovládač | Správanie |
| --- | --- |
| Veľkosť | 1–64 krokov. Kroky za aktuálnou veľkosťou sa zachovajú. |
| Rýchlosť | Dĺžka každého kroku, od 16 taktov po 1/32 triolu. Nad 1 taktom je rýchlosťou každý párny počet taktov až do 16 a jej nota je označená počtom rímskymi číslicami: 2 takty sú II, 16 taktov XVI. |
| Smer | Vpred, Vzad, striedavé smery, Náhodne alebo Náhodne+. |
| Náhodne+ | Zvolí iný krok, než aký práve zaznel. |
| Slučka: Nahraté | Končí posledným krokom s notami, CC alebo pomlčkou. |
| Slučka: Všetky | Zahŕňa celú mriežku. |
| Slučka: Vlastné | Končí na kroku zvolenom v poli Koniec slučky. |
| Synchr. hlasy | Na každom kroku spustí vzor každého hlasu od jeho prvej bodky. |

![Nastavenia sekvencéra riadia časovanie a trasu mriežky nezávisle od hlasov.](/screenshots/sequencer.png)
