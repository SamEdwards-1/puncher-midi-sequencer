---
title: Podmienené skoky
group: Tvorba sekvencie
description: Zopakujte frázu, odbočte alebo nechajte náhodu vybrať ďalší krok.
order: 7
---

## Pridanie skoku {#add-a-jump}

Vyberte krok a potom vedľa **+ Pridať notu** zvoľte **+ Pravidlo skoku**. Nastavte pravidlo, šancu a cieľ. Zameriavačom vyberiete cieľ priamo v mriežke. Každý krok môže mať jeden skok.

Keď pravidlo uspeje a uspeje aj losovanie šance, prehrávanie prejde na cieľ. Keď neuspeje, pokračuje bežnou trasou alebo na krok, ktorý zadáte v poli **Normálne**. Tlačidlom **X** skok odstránite.

![Tento krok v polovici prípadov skočí na krok 1, inak pokračuje normálne.](/screenshots/step-editor.png)

## Pravidlá skokov {#rules}

Pravidlá sú tie isté cykly, aké používajú [podmienky bodiek](/docs/voices#dot-conditions) hlasu, a ponuka pravidiel pri každom nakreslí prvých osem návštev: ● uspeje, ○ neuspeje.

| Pravidlo | Uspeje, keď… |
| --- | --- |
| Vždy | Pri každej návšteve. |
| 2:2–8:8 | Príde posledná návšteva v každej skupine dvoch až ôsmich. |
| 1x–7x | Zvolený počet návštev uspeje, potom jedna neuspeje. Cyklus sa opakuje. |

## Šanca {#probability}

**Šanca** je vedľa pravidla, od 10 % do 100 %. Zakaždým, keď pravidlo uspeje, nové losovanie rozhodne, či sa skok vykoná, takže pravidlo 2:2 so šancou 50 % skočí pri polovici svojich každých druhých návštev.

Pre jednoduchú variáciu dajte koncu frázy skok s pravidlom Vždy a šancou **50 %** späť na jej začiatok. Niektoré prechody frázu zopakujú, iné pokračujú do ďalšej časti.

Súbory uložené predtým, než skoky dostali šancu, sa otvoria tak, že každé percentuálne pravidlo je pravidlo Vždy s touto šancou. Ich pravidlá Predošlý a Nie predošlý, ktoré sledovali ktorýkoľvek skok predtým kdekoľvek v sekvencii, sa otvoria ako Vždy.

## Skoky v mriežke {#read-the-grid}

Skok má dve bodky rovnakej farby: jednu vpravo hore na zdrojovom kroku a jednu vpravo dole na cieľovom. Podľa dvojice uvidíte jeho trasu. V mriežke môže byť naraz viac dvojíc.

![Bodky rovnakej farby spájajú zdroj a cieľ skoku.](/screenshots/grid.png)
