---
title: Podmienené skoky
group: Tvorba sekvencie
description: Zopakujte frázu, odbočte alebo nechajte náhodu vybrať ďalší krok.
order: 7
---

## Pridajte skok {#add-a-jump}

Vyberte krok a **+ Pravidlo skoku** vedľa **+ Pridať notu**. Nastavte pravidlo, pravdepodobnosť a cieľ; zameriavač vyberie cieľ z mriežky. Každý krok má najviac jeden skok.

Ak uspeje pravidlo aj náhodný test, ide na cieľ; inak normálnou cestou alebo na určený **normálny** krok. **X** skok odstráni.

![Krok skočí na 1 v polovici prípadov, inak pokračuje.](/screenshots/step-editor.png)

## Pravidlá skoku {#rules}

Cykly sú rovnaké ako [podmienky bodov](/docs/voices#dot-conditions). Menu kreslí prvých osem návštev: ● úspech, ○ neúspech.

| Pravidlo | Kedy uspeje |
| --- | --- |
| Vždy | Každá návšteva |
| 2:2–8:8 | Posledná z dvoch až ôsmich návštev |
| 1x–7x | Zvolený počet uspeje, jedna zlyhá, cyklus sa opakuje |

## Pravdepodobnosť {#probability}

Vedľa pravidla je **Pravdepodobnosť**, 10–100 %. Pri každom úspechu pravidla sa žrebuje; 2:2 pri 50 % skočí pri polovici párnych návštev.

Na konci frázy dajte Vždy, **50 %**, späť na začiatok. Niektoré kolá zopakujú frázu, iné pokračujú.

Staré percentuálne pravidlá sa otvoria ako Vždy s danou pravdepodobnosťou. Last a Not last, ktoré sledovali predošlý skok kdekoľvek v sekvencii, sa otvoria ako Vždy.

## Čítanie skokov {#read-the-grid}

Hľadajte rovnaké písmeno a farbu. Značka vpravo hore označuje začiatok skoku, terč vpravo dole jeho cieľ. Na jeden krok môže smerovať viac skokov.

![Modré H označuje skok z kroku 8 na krok 1.](/screenshots/grid.png)
