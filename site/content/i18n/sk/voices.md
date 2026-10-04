---
title: Hlasy a vzory
group: Tvorba sekvencie
description: Dajte tým istým notám štyri rôzne rytmy, polohy a nástroje.
order: 6
---

## Štyri nezávislé hlasy {#independent-voices}

Každý hlas má vlastnú rýchlosť, dĺžku noty, pravidlo výberu noty, transpozíciu, velocity, MIDI kanál a rytmický vzor. Keď je zapnutý vstavaný syntetizátor, má aj nástroj.

Sekvencér určuje aktuálny akord. Pri každej aktívnej bodke vzoru si hlas vyberie z tohto akordu jednu notu podľa svojho nastavenia **Pravidlo**. Bez nôt je ticho. S jednou notou vyberie každé pravidlo práve ju.

![Všetky štyri riadky vzorov ostávajú viditeľné, kým upravujete jeden hlas. Pravým kliknutím na bodku otvoríte jej možnosti.](/screenshots/voices.png)

## Výber pravidla noty {#note-rules}

| Pravidlo | Výber noty |
| --- | --- |
| N-tá | Hlas 1 berie najnižšiu notu, hlas 2 ďalšiu a tak ďalej. Keď nôt nie je dosť, vezme najvyššiu. |
| Najnižšia / Najvyššia | Vždy spodná alebo vrchná nota. |
| Nahor / Nadol | Prechádza noty podľa výšky a na konci pokračuje od začiatku. |
| Nahor / nadol, Nadol / nahor | Odráža sa medzi krajmi bez opakovania obratovej noty. |
| Nahor / nadol +, Nadol / nahor + | Každú obratovú notu zahrá dvakrát. |
| Stúpanie / Klesanie | Posunie sa o dve pozície jedným smerom, potom o jednu späť, a na konci pokračuje odznova. |
| Zvonka dnu / Zvnútra von | Strieda noty od okrajov k stredu alebo od stredu von. |
| Okraje | Strieda najnižšiu a najvyššiu notu. |
| Náhodná | Zakaždým vyberá nezávisle; opakovania sú možné. |
| Premiešanie | Zahrá každú notu raz v náhodnom poradí, potom znova zamieša. |
| Prechádzka | Posunie sa náhodne o jednu pozíciu nahor alebo nadol, na kraji sa otočí dovnútra. |
| Bez opakovania | Vyberie inú výšku než naposledy, ak nejaká je. |

## Úprava vzoru {#pattern-dots}

Vzory obsahujú **1–16 bodiek**. Kliknutím bodku prepnete. Pravým kliknutím otvoríte artikuláciu, akcent, velocity, ratchet, šancu a podmienku. Ratchet opakuje notu v rámci bodky; šanca a [podmienky](#dot-conditions) rozhodujú, či zahrá.

Bodky ukazujú svoje nastavenia: ratchety nesú číslo, bodky s nízkou šancou sú duté a výdrže či ligatúry majú chvost. Kliknutím na číslo riadka vyberiete daný hlas bez zmeny jeho rytmu.

## Podmienky bodiek {#dot-conditions}

**Podmienka** bodky rozhoduje, pri ktorých prechodoch zahrá. Prechod je jedna návšteva hlasu na tejto bodke, takže každá bodka dostane jeden prechod pri každom zopakovaní vzoru. Cyklické podmienky fungujú ako podmienené trigy v štýle Elektron. Bodka s inou podmienkou než Vždy má v rohu malú značku.

Bodka zahrá, iba ak uspeje jej podmienka aj losovanie podľa nastavenia **Šanca**.

| Podmienka | Druh | Kedy hrá | Prechody 1–8 |
| --- | --- | --- | --- |
| Vždy | Stála | Pri každom prechode. Bodka nemá cyklické obmedzenie. | ● ● ● ● ● ● ● ● |
| 2:2 | Druhý z dvoch | Pri prvom prechode je ticho; hrá pri druhom z každých dvoch (prechody 2, 4, 6, 8…). | ○ ● ○ ● ○ ● ○ ● |
| 3:3 | Tretí z troch | Pri prechodoch 1 a 2 je ticho; hrá pri treťom z každých troch (prechody 3, 6, 9, 12…). | ○ ○ ● ○ ○ ● ○ ○ |
| 4:4 | Štvrtý zo štyroch | Pri prechodoch 1–3 je ticho; hrá pri štvrtom z každých štyroch (prechody 4, 8, 12, 16…). | ○ ○ ○ ● ○ ○ ○ ● |
| 1x | Raz áno, raz nie | Strieda: jeden prechod zahrá, ďalší vynechá. | ● ○ ● ○ ● ○ ● ○ |
| 2x | Dvakrát áno, raz nie | Zahrá dva prechody za sebou, potom tretí vynechá. | ● ● ○ ● ● ○ ● ● |
| 3x | Trikrát áno, raz nie | Zahrá tri prechody za sebou, potom štvrtý vynechá. | ● ● ● ○ ● ● ● ○ |
| Predošlá | Nasleduje predchádzajúcu bodku | Hrá, iba ak predchádzajúca bodka hlasu zahrala. Ak tá neprešla losovaním šance alebo podmienkou, táto ostane tichá. | Závisí od predchádzajúcej bodky |
| Nie predošlá | Opak podmienky Predošlá | Hrá, iba ak predchádzajúca bodka hlasu nezahrala. Hodí sa na záložné noty a striedavé odpovede. | Závisí od predchádzajúcej bodky |

Predošlá a Nie predošlá reagujú na šancu bodky pred nimi, takže v spojení s bodkou s nízkou šancou vznikne vzor, ktorý sa mení pri každom opakovaní.

## Kde krok začína {#pattern-phase}

Vzory hlasov predvolene pokračujú cez kroky sekvencéra. Pri kroku dlhom jeden takt a hlase v osminách použije krok 1 bodky 1–8 a krok 2 bodky 9–16 šestnásťbodkového vzoru. Voľba **Synchr. hlasy** namiesto toho spustí vzory na každom kroku odznova.

Piano roll a dráhy velocity ukazujú tie isté noty. Keď je sekvencia zastavená alebo pozastavená, podržte ukazovateľ nad notou v piano rolli alebo nad jej lízatkom v dráhe velocity: nota sa zvýrazní a na bodku, ktorá ju zahrala, odskočí hudobná nota. Keď podržíte ukazovateľ nad bodkou, jej noty sa v dráhe velocity presunú dopredu a ostatné ostanú stlmené.

## Bodky, na ktoré krok dosiahne {#pace-bands}

Za každým riadkom vzoru vyznačuje orámovaný **pás** bodky, ktoré daný hlas zahrá, kým sekvencér stojí na jednom kroku. Jeho dĺžka vyplýva z dvoch rýchlostí: **Rýchlosť** sekvencéra vydelená rýchlosťou hlasu. Pri kroku dlhom 1 takt dosiahne hlas s rýchlosťou 1/16 na 16 bodiek, hlas s 1/8 na 8, hlas s 1/4 na 4 a hlas s 1/2 na 2. Pás nikdy nepokryje viac bodiek, než má vzor.

Keď je sekvencia zastavená, pásy ukazujú krok v editore. Počas prehrávania sledujú krok, ktorý práve znie. Zmeňte ktorúkoľvek z oboch rýchlostí a pásy okamžite zmenia dĺžku. Ak krok moduluje rýchlosť hlasu alebo dĺžku vzoru, pás ukazuje modulovanú hodnotu.

![Krok 1 sekvencie s rýchlosťou 1 takt. Hlasy s rýchlosťou 1/16, 1/8, 1/4 a 1/2 dosiahnu na 16, 8, 4 a 2 bodky.](/screenshots/pace-bands.png)

## Keď sa pás zalomí {#band-wraps}

Vzory pokračujú cez kroky, takže každý pás začína tam, kde predchádzajúci krok skončil. Keď pás presiahne koniec vzoru, rozdelí sa na dve časti: jedna siaha po poslednú bodku a zvyšok pokračuje od bodky 1. Konce v mieste rozdelenia sú hranaté.

Tu hlas 2 hrá osminové noty z 12-bodkového vzoru. Krok 1 dosiahne na bodky 1–8, takže krok 2 zahrá bodky 9–12 a potom 1–4. So zapnutou voľbou **Synchr. hlasy** začína každý krok znova od bodky 1.

![Krok 2 tej istej sekvencie. Pás hlasu 2 sa delí na bodky 9–12 a 1–4; hlasy 3 a 4 sa posunuli na bodky 5–8 a 3–4.](/screenshots/pace-bands-wrap.png)

## Hlasy, ktoré hrajú tú istú notu {#collisions}

Keď dva či viaceré hlasy znejú na tej istej klávese v rovnakom čase, nad každou bodkou, ktorá ju zahrala, sa objaví **šípka** smerujúca nadol. Každá kolízia má vlastnú farbu, takže šípky jednej farby patria k sebe. Keď hlas znova udrie vlastnú klávesu, nie je to kolízia. Šípky opisujú krok v editore.

Podržte ukazovateľ nad označenou bodkou a v jej popise uvidíte klávesu a ostatné hlasy. Šípky jej kolízií sa pritom pohupujú.

Tento príklad hrá jeden akord, C4–E4–G4. Hlas 1 používa pravidlo **Najnižšia** s rýchlosťou 1/8, takže na každej bodke hrá C4. Hlas 2 používa **Nahor** s rýchlosťou 1/4. Jeho prvá bodka hrá C4 spolu s prvými dvoma bodkami hlasu 1 (červená). Jeho štvrtá sa vráti na C4, kým hlas 1 hrá svoje posledné dve (žltá).

![Červené a žlté šípky označujú dve kolízie na C4 medzi hlasom 1 a hlasom 2.](/screenshots/collision-dots.png)

## Kolízie v piano rolli {#collisions-piano-roll}

Piano roll pod editorom kroku ukazuje tie isté kolízie: noty rôznych hlasov na tej istej klávese, ktoré sa časovo prekrývajú. Každá nota je nakreslená farbou svojho hlasu. Zbaľte klaviatúru na klávesy, ktoré sekvencia hrá, a kolízie budú bližšie pri sebe.

Keď v dráhe velocity podržíte ukazovateľ nad bodkou, jej noty sa presunú dopredu. Tu podržanie ukazovateľa nad prvou bodkou hlasu 2 zdvihne jej C4 nad dve noty C4 hlasu 1 na začiatku taktu. Na 3. dobe sa posledné C4 hlasu 2 opäť prekrýva s C4 hlasu 1.

![Podržanie ukazovateľa nad prvou bodkou hlasu 2 presunie jej C4 v piano rolli dopredu, nad noty hlasu 1 na tej istej klávese.](/screenshots/collisions.png)

## Opätovné použitie sady hlasov {#reuse-patterns}

Šípkami pod riadkami vzorov exportujete alebo importujete súbor `.midiseqpat.json`. Obsahuje nastavenia a vzory všetkých štyroch hlasov. Import nahradí hlasy v jednej operácii, ktorú vrátite jedným krokom späť, a sekvencér aj jeho kroky nechá nedotknuté.
