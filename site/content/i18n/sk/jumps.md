---
title: Podmienené skoky
group: Tvorba sekvencie
description: Zopakujte frázu, odbočte alebo nechajte náhodu vybrať ďalší krok.
order: 7
---

## Pridanie skoku {#add-a-jump}

Vyberte krok a potom vedľa **+ Pridať notu** zvoľte **+ Pravidlo skoku**. Nastavte pravidlo a cieľ. Zameriavačom vyberiete cieľ priamo v mriežke. Každý krok môže mať jeden skok.

Keď pravidlo uspeje, prehrávanie prejde na cieľ. Keď neuspeje, pokračuje bežnou trasou alebo na krok, ktorý zadáte v poli **Normálne**. Tlačidlom **X** skok odstránite.

![Tento krok v polovici prípadov skočí na krok 1, inak pokračuje normálne.](/screenshots/step-editor.png)

## Pravidlá skokov {#rules}

| Pravidlo | Uspeje, keď… |
| --- | --- |
| Vždy | Pri každej návšteve. |
| 1x–7x | Zvolený počet návštev uspeje, potom jedna neuspeje. Cyklus sa opakuje. |
| 2:2–8:8 | Príde posledná návšteva v každej skupine dvoch až ôsmich. |
| 10%–90% | Nové losovanie uspeje so zvolenou pravdepodobnosťou. |
| Predošlý | Posledný skúšaný skok uspel. |
| Nie predošlý | Posledný skúšaný skok neuspel. |

Pre jednoduchú variáciu dajte koncu frázy skok s pravidlom **50%** späť na jej začiatok. Niektoré prechody frázu zopakujú, iné pokračujú do ďalšej časti.

## Skoky v mriežke {#read-the-grid}

Skok má dve bodky rovnakej farby: jednu vpravo hore na zdrojovom kroku a jednu vľavo dole na cieľovom. Podľa dvojice uvidíte jeho trasu. V mriežke môže byť naraz viac dvojíc.

![Bodky rovnakej farby spájajú zdroj a cieľ skoku.](/screenshots/grid.png)
