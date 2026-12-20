---
title: Hlasy a vzory
group: Tvorba sekvencie
description: Dajte tým istým notám štyri rôzne rytmy, polohy a nástroje.
order: 6
---

## Štyri nezávislé hlasy {#independent-voices}

Každý hlas má vlastnú rýchlosť, **Gate** (ako dlho každá nota znie, ako podiel jeho rýchlosti), pravidlo výberu noty, transpozíciu, [prispôsobenie stupnici](/docs/scales#scale-fit), velocity, MIDI kanál a rytmický vzor. Keď je zapnutý vstavaný syntetizátor, má aj nástroj. Tlačidlo reťaze vedľa **Nástroja** synchronizuje hlasy: keď je zapnuté, každý hlas preberie nástroj vybraného hlasu a zmena jedného zmení všetky.

Sekvencér určuje aktuálny akord. Pri každej aktívnej bodke vzoru si hlas vyberie z tohto akordu jednu notu podľa svojho nastavenia **Pravidlo**. Bez nôt je ticho. S jednou notou vyberie každé pravidlo práve ju.

![Hlas 4 otvorený na svojej štvrtej bodke, ligatúre na 3:3, s možnosťami bodky pod jeho bodkami. Ostatné hlasy ostávajú viditeľné ako malé bodky.](/screenshots/voices.png)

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

Vzory obsahujú **1–16 bodiek**. Kliknutím bodku prepnete a otvoríte na nej jej hlas. Pravým kliknutím, alebo dlhým stlačením na dotykovej obrazovke, otvoríte jej hlas bez prepnutia. V oboch prípadoch sa riadok rozšíri na kartu: nastavenia hlasu v lište navrchu, vedľa jeho očíslovaných bodiek počet bodiek vzoru a pod nimi možnosti bodky v ďalšej lište — zapnutá alebo vypnutá, artikulácia, akcent, velocity, ratchet, šanca a podmienka. Kopírovanie, prilepenie, posun, výmena, vloženie a obnovenie sú tlačidlá na pravom konci lišty, alebo za tlačidlom **⋯** tam, keď je lišta príliš úzka na zobrazenie všetkých. Keď ukazovateľom nabehnete na možnosť inú než akcent či velocity, zobrazí sa jej ozubené koliesko, ktorým ju môže CC [modulovať](/docs/modulation#dot-options); ozubené koliesko má aj každé nastavenie hlasu okrem velocity, pri Stlmiť rozhoduje, či hlas hrá. Ratchet opakuje notu v rámci bodky; šanca a [podmienky](#dot-conditions) rozhodujú, či zahrá.

Kým je hlas otvorený, kliknutím alebo pravým kliknutím na inú z jeho bodiek, alebo šípkami, Home a End, upravujete inú bodku. Tlačidlo zavrieť v rohu karty, alebo Escape, ju zavrie. Ostatné hlasy ostávajú malé a priebežne zobrazujú každú úpravu. V piano rolli sú noty vybranej bodky orámované a prvá má štítok s bodkou, jej notou a velocity.

Na telefóne klepnutím na bodku ju prepnete a otvoríte na nej jej hlas, alebo dlhým stlačením otvoríte jej hlas bez prepnutia. **Možnosti** v lište naspodku otvoria možnosti bodky v hárku. Pozrite si [Na telefóne](/docs/the-interface#phone).

Bodky ukazujú svoje nastavenia: ratchet rozdelí bodku na jej údery, šanca pod 100 % vyplní zodpovedajúci podiel bodky, akcent ju zväčší alebo zmenší, podmienka označí jej roh a výdrž či ligatúra ju spojí s nasledujúcou bodkou. **Výdrž** vyplní celý krok bodky, ignoruje nastavenie Gate hlasu a ukončí notu presne na konci bodky, takže ďalšia bodka znova udrie. **Ligatúra** zadrží ukončenie noty: pri spojení rovnakých nôt znie ako jedna súvislá nota a pri spojení rôznych začne ďalšia nota skôr, než prvá doznie, takže syntetizátor s glide medzi nimi kĺže. V piano rolli editora obálok sa držaná nota končí tvrdým zastavením a nota s ligatúrou má oblúk do noty, s ktorou sa spája. Kliknutím na číslo alebo nástroj riadka vyberiete daný hlas a otvoríte ho, alebo ho ďalším kliknutím zatvoríte, bez zmeny jeho rytmu.

## Predvoľby rytmov {#rhythm-presets}

**Prútik** na začiatku lišty otvoreného hlasu, pred **Vzorom**, otvorí jeho **Predvoľby**: pomenované rytmy, od ktorých môžete začať, a spôsoby, ako tvarovať bodky, ktoré hlas má. Panel sa zobrazuje pod kartou, takže bodky ostávajú na očiach, kým ich mení; tam, kde sa dole nezmestí a hore je viac miesta, sa otvorí nahor. Escape alebo kliknutie mimo ho zatvorí, okrem kliknutia na bodky samotného hlasu alebo prázdne pozadie jeho karty, aby ste mohli s otvoreným panelom [niektoré vybrať](#select-dots). Každá zmena, ktorú robí, sa vráti jedným krokom späť.

Pole **Predvoľba** navrchu zobrazuje názov rytmu, ktorému bodky zodpovedajú, alebo **Vlastný**, ak nezodpovedajú žiadnej predvoľbe. Zoznam pod ňou obsahuje vstavané predvoľby v dvoch častiach: **Perkusie** s Bicími, Clave a latino, Polymetrami a Variáciami, a **Melódia** s Pulzmi a Frázami, potom [vaše vlastné predvoľby](#custom-presets) v časti **Vlastný**. Každá predvoľba ukazuje svoje bodky, rýchlosť a pravidlo, ak nejaké má. Ukazovateľom na predvoľbu nabehnite, alebo sa k nej presuňte šípkami, a vyskúšate ju na bodkách karty, nakreslených prerušovane s pásom, ktorý by jej rýchlosť dosiahla. Keď ukazovateľ odsuniete, vlastné bodky hlasu sa vrátia. Kliknutím alebo Enterom ju zvolíte: nastaví bodky, dĺžku vzoru, rýchlosť a pravidlo, ak ho predvoľba má. [Tabuľka nižšie](#preset-table) uvádza vstavané predvoľby.

Predvoľba, na ktorú nabehnete ukazovateľom alebo sa k nej presuniete klávesmi, ukazuje na konci svojho riadka ozubené koliesko. Otvorí [moduláciu Predvoľby](/docs/modulation#pattern-automation) hlasu, tú istú z každého riadka, takže vzor môžete automatizovať, kdekoľvek v zozname ste. Z klávesnice stlačte Tab zo zoznamu a dostanete sa na koliesko predvoľby, ktorá tam svieti.

Na telefóne prútik vedľa tlačidla nastavení otvoreného hlasu otvorí predvoľby v hárku. **Predvoľba** otvorí zoznam vo vlastnom hárku a výber predvoľby tam nastaví bodky hneď. V tom zozname ostáva koliesko na riadku zaškrtnutej predvoľby a pole Predvoľba si ponecháva aj vlastné koliesko. Pozrite si [Na telefóne](/docs/the-interface#phone).

## Vlastné predvoľby {#custom-presets}

**Uložiť aktuálny vzor ako predvoľbu** na pravom konci riadka s **Údermi**, **Dĺžkou** a **Otočením** uloží rytmus hlasu ako vašu vlastnú predvoľbu: jeho bodky presne tak, ako ste ich nakreslili, so všetkými možnosťami každej bodky, v počte, aký je vzor dlhý, a jeho rýchlosť. Pomenujte ju v poli, ktoré sa otvorí pod týmto riadkom, a stlačte **Uložiť** alebo Enter; Escape alebo **Zrušiť** ho opustí. Zaradí sa na koniec zoznamu v časti **Vlastný**, zaškrtnutá, keďže bodky sú teraz touto predvoľbou, a odteraz funguje ako vstavaná: vyskúšajte ju, zvoľte ju pre ľubovoľný hlas alebo pre [vybrané bodky](#select-dots), alebo ju zvoľte ako hodnotu [modulácie Predvoľby](/docs/modulation#pattern-automation). Vlastná predvoľba si nepamätá pravidlo, takže jej zvolením ostane pravidlo hlasu, aké je.

Každá má na konci svojho riadka tlačidlo **odstrániť**, zobrazené spolu s kolieskom. Odstránenie sa vracia jedným krokom späť, rovnako ako uloženie. Patch môže mať najviac 16 vlastných predvolieb; ak chcete uložiť ďalšiu, jednu najprv odstráňte.

Vaše predvoľby patria k patchu. Sú uložené v jeho súbore a vrátia sa s ním, takže súbor, ktorého obálky jednu z nich pomenúvajú, zahrá rovnako, kdekoľvek ho otvoríte. Nový patch začína bez nich. Modulácia Predvoľby, ktorá pomenúva predvoľbu, ktorú potom odstránite, tam zahrá bodky tak, ako sú nakreslené; predvoľba uložená neskôr zaujme ďalšie voľné miesto v zozname, nie miesto odstránenej, kým nie je použitých všetkých 16.

## Výber bodiek {#select-dots}

Ak chcete zmeniť len časť vzoru, najprv vyberte niektoré bodky hlasu. **Ťahajte** cez ne myšou, tak ako cez kroky v mriežke. Obdĺžnik môže začať kdekoľvek v paneli Vzory okrem ovládača: na bodke, v priestore vedľa krátkeho vzoru, na prázdnom pozadí otvorenej karty alebo medzi riadkami. Vyberie bodky, ktoré zasiahne pozdĺž riadka, až po koniec vzoru, v jednom hlase: v riadku, v ktorom začal, alebo ak začal mimo riadka, v otvorenom hlase, ak ho zasiahne, inak v hlase, ktorého riadok zasiahne najbližšie k miestu, kde začal. Hneď ako obdĺžnik začne, bodka, ktorej možnosti boli otvorené, stratí kruh označujúci výber a každá bodka, ktorú obdĺžnik zasiahne, ho dostane namiesto nej, ako ťaháte. V hlase, ktorý nie je otvorený, sa hlas po pustení otvorí na prvej z nich. Stlačenie na bodke, ktoré nezasiahne inú bodku, je naďalej kliknutím na túto bodku. Kliknutím na bodku so **Shiftom** vyberiete každú bodku od tej, ktorej možnosti sú otvorené, po túto, alebo stlačte **Shift** so šípkami, Home alebo End. V rozložení pre telefón začína obdĺžnik myšou medzi bodkami; prstom podržte jednu z bodiek otvoreného hlasu a potom ťahajte po riadku.

Kým sú bodky vybrané, možnosti bodky pod kartou patria im: lišta uvádza, koľko ich je vybraných, a nastavenie **zapnutá alebo vypnutá**, **artikulácia**, **akcent**, **velocity**, **ratchet**, **šanca** alebo **podmienka** sa použije na každú vybranú bodku a celú zmenu vrátite späť jedným krokom. Tam, kde sa bodky líšia, nesvieti žiadna voľba, zoznam je prázdny a hlási **Zmiešané**, a prepínač je vypnutý so slovom **Zmiešané** vedľa; jeho prepnutím ich zapnete všetky. Velocity ukazuje rozsah, ktorý bodky pokrývajú, napríklad 89–99: tlačidlá krokov, ťahanie alebo šípky posunú každú bodku o rovnakú hodnotu a zachovajú ich odstupy a zadaná velocity nastaví najnižšiu na túto hodnotu a ostatné posunie o rovnaký rozdiel. Tieto možnosti nemajú ozubené koliesko, kým je vybraných viac bodiek, keďže CC riadi jednu bodku. Prilepenie a obnovenie platia pre každú vybranú bodku; kopírovanie a posuny počkajú, kým nie je vybraná jedna bodka.

Kým sú bodky vybrané, panel Predvoľby hlási **Len na 4 vybrané bodky**. Predvoľba, na ktorú nabehnete ukazovateľom, sa skúša len na týchto bodkách a jej zvolením sa tam dostanú jej bodky, každá je bodkou predvoľby na tom istom mieste, pričom bodky predvoľby sa opakujú cez vzor. Dĺžka vzoru hlasu, rýchlosť a pravidlo ostávajú, aké sú. Lišta **Úpravy** pôsobí aj na vybrané bodky, ako keby boli celým vzorom: Zdvojiť a Polovica ich vyplnia, namiesto zmeny dĺžky vzoru. Údery, Dĺžka a Otočenie stále prekreslia celý vzor.

Výber zruší vybranie ktorejkoľvek bodky a jej kruh sa vráti na tú bodku: kliknutie na bodku, pravé kliknutie, šípky bez Shiftu alebo dlhé stlačenie. Rovnako **Všetky bodky** v paneli a **Escape**. Zavretie hlasu ho tiež zruší.

![Predvoľby hlasu 1 otvorené pod jeho kartou, so Son clave 3–2 označenou v zozname a vyskúšanou na bodkách karty, nakreslených prerušovane. Pod zoznamom sú euklidovské ovládače, Rýchlosť a lišta Úpravy.](/screenshots/presets.png)

## Euklidovské rytmy a úpravy {#euclidean}

Pod zoznamom **Údery**, **Dĺžka** a **Otočenie** nakreslia **euklidovský rytmus**: Údery zapnutých bodiek, rozložených čo najrovnomernejšie cez vzor dlhý Dĺžka bodiek, otočených o Otočenie bodiek neskôr. Ovládače vychádzajú z bodiek, ktoré hlas má — koľko je zapnutých, aký je vzor dlhý a ako ďaleko sú otočené — a každá zmena bodky okamžite prekreslí. Euklidovský rytmus sa zapisuje E(údery, dĺžka): E(3, 8) je tresillo, tri údery na osem bodiek.

Predvoľba, Údery, Dĺžka, Otočenie a Rýchlosť majú každé ozubené koliesko, takže obálka kroku môže meniť rytmus hlasu. Obálka Predvoľby mení len bodky, ktoré začnú, kým drží inú predvoľbu, po dobu jednej slučky vzoru, a nikdy rýchlosť; Údery, Dĺžka a Otočenie menia celý krok. Predvoľbu hlasu a jeho euklidovské nastavenia nemožno modulovať naraz. Bodky, ktoré nakreslíte, sa zachovajú a kroky bez obálky ich zahrajú tak, ako sú nakreslené. Pozrite si [Automatizácia vzoru](/docs/modulation#pattern-automation).

Ďalej je **Rýchlosť** hlasu, rovnaký ovládač ako v jeho lište, a lišta **Úpravy**:

| Úprava | Čo robí |
| --- | --- |
| Obrátiť | Prehrá bodky odzadu. |
| Invertovať | Každú zapnutú bodku vypne a každú vypnutú zapne. |
| Zrkadliť | Druhá polovica sa stane prvou polovicou prehranou odzadu. |
| Zdvojiť | Zahrá každú bodku dvakrát a zdvojí dĺžku až na 16 bodiek. |
| Polovica | Ponechá každú druhú bodku a zníži dĺžku na polovicu. |
| Náhodne | Premieša bodky a ponechá rovnaký počet zapnutých. |
| Vymazať / Vyplniť | Vypne každú bodku, alebo zapne každú bodku. |

Bodky sa presúvajú so svojimi možnosťami a noty držané cez viac bodiek ostanú spojené tam, kde bodky ostanú vedľa seba. Posledný riadok panela povie, čím bodky sú — koľko ich je zapnutých, aký euklidovský rytmus tvoria a ktorá je to predvoľba, ak nejaká — a koľko z nich dosiahne jeden krok.

## Vstavané predvoľby {#preset-table}

Predvoľby, tak ako ich ukazuje zoznam. ● je zapnutá bodka, ○ vypnutá bodka a – bodka držaná z predchádzajúcej, takže nota cez ňu znie. Predvoľba nastaví vlastnú rýchlosť; tá s pravidlom nastaví aj to a tá bez neho ponechá pravidlo hlasu.

| Predvoľba | Skupina | Bodky | Rýchlosť | Pravidlo |
| --- | --- | --- | --- | --- |
| Rovné štvrte | Bicie | ● ○ ○ ○ ● ○ ○ ○ ● ○ ○ ○ ● ○ ○ ○ | 1/16 |  |
| Backbeat | Bicie | ○ ○ ○ ○ ● ○ ○ ○ ○ ○ ○ ○ ● ○ ○ ○ | 1/16 |  |
| Osminový hi-hat | Bicie | ● ○ ● ○ ● ○ ● ○ ● ○ ● ○ ● ○ ● ○ | 1/16 |  |
| Boom bap | Bicie | ● ○ ○ ○ ○ ○ ○ ● ○ ○ ● ○ ○ ○ ○ ○ | 1/16 |  |
| Šejker | Bicie | ● ● ● ○ ● ● ● ○ | 1/16 |  |
| Son clave 3–2 | Clave a latino | ● ○ ○ ● ○ ○ ● ○ ○ ○ ● ○ ● ○ ○ ○ | 1/16 |  |
| Rumba clave | Clave a latino | ● ○ ○ ● ○ ○ ○ ● ○ ○ ● ○ ● ○ ○ ○ | 1/16 |  |
| Tresillo | Clave a latino | ● ○ ○ ● ○ ○ ● ○ | 1/16 |  |
| Cinquillo | Clave a latino | ● ○ ● ● ○ ● ● ○ | 1/16 |  |
| Bossa nova | Clave a latino | ● ○ ○ ● ○ ○ ● ○ ○ ○ ● ○ ○ ● ○ ○ | 1/16 |  |
| Cáscara | Clave a latino | ● ○ ● ○ ● ● ○ ● ○ ● ○ ● ● ○ ● ○ | 1/16 |  |
| Päť proti štyrom | Polymetre | ● ○ ● ○ ● | 1/16 |  |
| Sedem | Polymetre | ● ○ ● ○ ● ● ○ | 1/16 |  |
| Cval (osminové trioly) | Polymetre | ● – ● ● – ● ● – ● ● – ● | 1/8 triola |  |
| Ghost noty | Variácie | ● ○ ● ○ ● ○ ● ● ● ○ ● ○ ● ○ ● ● | 1/16 |  |
| Prechod každý štvrtý | Variácie | ● ○ ○ ○ ● ○ ○ ○ ● ○ ○ ○ ● ● ● ● (bodky 14–16 na 4:4) | 1/16 |  |
| Každá bodka | Pulzy | ● ● ● ● ● ● ● ● | 1/16 |  |
| Štvrťové | Pulzy | ● ● ● ● | 1/4 |  |
| Medzidoby | Pulzy | ○ ● ○ ● ○ ● ○ ● | 1/8 |  |
| Každá tretia | Pulzy | ● ○ ○ | 1/16 |  |
| Držaný tón | Frázy | ● – – – | 1/4 |  |
| Štvrťové legato | Frázy | ● – ● – ● – ● – | 1/8 |  |
| Osminy s bodkou | Frázy | ● – – ● – – ● – – ● – – ● – – ○ | 1/16 |  |
| Charleston | Frázy | ● – – ● – ○ ○ ○ | 1/8 |  |
| Habanera | Frázy | ● – – ● ● – ● – | 1/16 |  |
| Pedál a odpoveď | Frázy | ● – – – ○ ● ● ● | 1/8 | Okraje |
| Beh arpeggia | Frázy | ● ● ● ● ● ● ● – | 1/16 | Nahor |
| Výzva a pauza | Frázy | ● ● ○ ● – ○ ○ ○ | 1/8 |  |

## Podmienky bodiek {#dot-conditions}

**Podmienka** bodky rozhoduje, pri ktorých prechodoch zahrá. Prechod je jedna návšteva hlasu na tejto bodke, takže každá bodka dostane jeden prechod pri každom zopakovaní vzoru. Cyklické podmienky fungujú ako podmienené trigy v štýle Elektron. Bodka s inou podmienkou než Vždy má v rohu malú značku.

Bodka zahrá, iba ak uspeje jej podmienka aj losovanie podľa nastavenia **Šanca**. Ponuka podmienok pri každom cykle nakreslí jeho prvých osem prechodov vedľa názvu, tak ako tabuľka nižšie. Cykly sú tie isté ako [pravidlá skoku](/docs/jumps#rules).

| Podmienka | Druh | Kedy hrá | Prechody 1–8 |
| --- | --- | --- | --- |
| Vždy | Stála | Pri každom prechode. Bodka nemá cyklické obmedzenie. | ● ● ● ● ● ● ● ● |
| 2:2 | Druhý z dvoch | Pri prvom prechode je ticho; hrá pri druhom z každých dvoch (prechody 2, 4, 6, 8…). | ○ ● ○ ● ○ ● ○ ● |
| 3:3 | Tretí z troch | Pri prechodoch 1 a 2 je ticho; hrá pri treťom z každých troch (prechody 3, 6, 9, 12…). | ○ ○ ● ○ ○ ● ○ ○ |
| 4:4 | Štvrtý zo štyroch | Pri prechodoch 1–3 je ticho; hrá pri štvrtom z každých štyroch (prechody 4, 8, 12, 16…). | ○ ○ ○ ● ○ ○ ○ ● |
| 5:5–8:8 | Posledný z piatich až ôsmich | Hrá pri poslednom prechode z každých piatich, šiestich, siedmich alebo ôsmich. 8:8 hrá raz za osem prechodov. | ○ ○ ○ ○ ○ ○ ○ ● (8:8) |
| 1x | Raz áno, raz nie | Strieda: jeden prechod zahrá, ďalší vynechá. | ● ○ ● ○ ● ○ ● ○ |
| 2x | Dvakrát áno, raz nie | Zahrá dva prechody za sebou, potom tretí vynechá. | ● ● ○ ● ● ○ ● ● |
| 3x | Trikrát áno, raz nie | Zahrá tri prechody za sebou, potom štvrtý vynechá. | ● ● ● ○ ● ● ● ○ |
| 4x–7x | Štyrikrát až sedemkrát áno, raz nie | Zahrá štyri až sedem prechodov za sebou, potom jeden vynechá. 7x vynechá iba ôsmy. | ● ● ● ● ● ● ● ○ (7x) |
| Predošlá | Nasleduje predchádzajúcu bodku | Hrá, iba ak predchádzajúca bodka hlasu zahrala. Ak tá neprešla losovaním šance alebo podmienkou, táto ostane tichá. | Závisí od predchádzajúcej bodky |
| Nie predošlá | Opak podmienky Predošlá | Hrá, iba ak predchádzajúca bodka hlasu nezahrala. Hodí sa na záložné noty a striedavé odpovede. | Závisí od predchádzajúcej bodky |

Predošlá a Nie predošlá reagujú na šancu bodky pred nimi, takže v spojení s bodkou s nízkou šancou vznikne vzor, ktorý sa mení pri každom opakovaní.

## Kde krok začína {#pattern-phase}

Vzory hlasov predvolene pokračujú cez kroky sekvencéra. Pri kroku dlhom jeden takt a hlase v osminách použije krok 1 bodky 1–8 a krok 2 bodky 9–16 šestnásťbodkového vzoru. Voľba **Synchr. hlasy** namiesto toho spustí vzory na každom kroku odznova.

Piano roll a dráhy velocity ukazujú tie isté noty. Keď je sekvencia zastavená alebo pozastavená, podržte ukazovateľ nad notou v piano rolli alebo nad jej lízatkom v dráhe velocity: nota sa zvýrazní a na bodku, ktorá ju zahrala, odskočí nota nakreslená ako rýchlosť hlasu: šestnástina pri hlase v šestnástinách, osmina s bodkou pri hlase v osminách s bodkou a modulovaná rýchlosť tam, kde ju krok moduluje. Keď podržíte ukazovateľ nad bodkou, jej noty sa v piano rolli orámujú.

## Bodky, na ktoré krok dosiahne {#pace-bands}

Za každým riadkom vzoru vyznačuje tieňovaný **pás** bodky, ktoré daný hlas zahrá, kým sekvencér stojí na jednom kroku. Jeho dĺžka vyplýva z dvoch rýchlostí: **Rýchlosť** sekvencéra vydelená rýchlosťou hlasu. Pri kroku dlhom 1 takt dosiahne hlas s rýchlosťou 1/16 na 16 bodiek, hlas s 1/8 na 8, hlas s 1/4 na 4 a hlas s 1/2 na 2. Pás nikdy nepokryje viac bodiek, než má vzor.

Číslo na pravom konci riadka hovorí, koľkokrát sa celý vzor v tomto kroku otočí: **1×** raz, **½×** polovicu, **2⅔×** dvakrát a ešte dve tretiny. Zlomok, ktorý sa nezmestí, sa zaokrúhli a jeho popis ho uvádza presne.

Keď je sekvencia zastavená, pásy ukazujú krok v editore. Počas prehrávania sledujú krok, ktorý práve znie. Zmeňte ktorúkoľvek z oboch rýchlostí a pásy okamžite zmenia dĺžku. Ak krok moduluje rýchlosť hlasu alebo dĺžku vzoru, pás ukazuje modulovanú hodnotu.

![Krok 1 sekvencie s rýchlosťou 1 takt. Hlasy s rýchlosťou 1/16, 1/8, 1/4 a 1/2 dosiahnu na 16, 8, 4 a 2 bodky.](/screenshots/pace-bands.png)

## Keď sa pás zalomí {#band-wraps}

Vzory pokračujú cez kroky, takže každý pás začína tam, kde predchádzajúci krok skončil. Keď pás presiahne koniec vzoru, rozdelí sa na dve časti: jedna siaha po poslednú bodku a zvyšok pokračuje od bodky 1. Konce v mieste rozdelenia sú hranaté.

Tu hlas 2 hrá osminové noty z 12-bodkového vzoru. Krok 1 dosiahne na bodky 1–8, takže krok 2 zahrá bodky 9–12 a potom 1–4. So zapnutou voľbou **Synchr. hlasy** začína každý krok znova od bodky 1.

![Krok 2 tej istej sekvencie. Pás hlasu 2 sa delí na bodky 9–12 a 1–4; hlasy 3 a 4 sa posunuli na bodky 5–8 a 3–4.](/screenshots/pace-bands-wrap.png)

## Hlasy, ktoré hrajú tú istú notu {#collisions}

Keď dva či viaceré hlasy znejú na tej istej klávese v rovnakom čase, nad každou bodkou, ktorá ju zahrala, sa objaví **šípka** smerujúca nadol. Každá kolízia má vlastnú farbu, takže šípky jednej farby patria k sebe. Keď hlas znova udrie vlastnú klávesu, nie je to kolízia. Šípky opisujú krok v editore.

Podržte ukazovateľ nad označenou bodkou a v jej popise uvidíte klávesu a ostatné hlasy. Šípky jej kolízií sa pritom pohupujú.

Tento príklad hrá jeden akord, C4–E4–G4, v polotaktových krokoch. Hlas 1 používa pravidlo **Nahor** s rýchlosťou 1/16, takže akord vystupuje. Hlas 2 používa **Najnižšia** s rýchlosťou 1/8, takže na každej bodke hrá C4. Ich prvé bodky hrajú C4 spolu (červená). Siedma bodka hlasu 1 sa vráti na C4, kým hlas 2 hrá svoju štvrtú (žltá).

![Červené a žlté šípky označujú dve kolízie na C4 medzi hlasom 1 a hlasom 2.](/screenshots/collision-dots.png)

## Kolízie v piano rolli {#collisions-piano-roll}

Piano roll pod riadkami vzorov ukazuje tie isté kolízie: noty rôznych hlasov na tej istej klávese, ktoré sa časovo prekrývajú. Každá nota je nakreslená farbou svojho hlasu. Zbaľte klaviatúru na klávesy, ktoré sekvencia hrá, a kolízie budú bližšie pri sebe.

Nabehnite ukazovateľom na bodku a jej noty sa v rolli orámujú. Tu je otvorená karta Dynamika hlasu 2 a myš je na jeho prvej bodke: jeho C4 na začiatku taktu znie spolu s prvým C4 hlasu 1. V polovici druhej doby sa štvrté C4 hlasu 2 stretne so siedmym hlasu 1.

![Prvá bodka hlasu 2 pod myšou, jej C4 orámované v piano rolli tam, kde súčasne znie C4 hlasu 1.](/screenshots/collisions.png)

## Opätovné použitie sady hlasov {#reuse-patterns}

Šípkami v záhlaví **Vzory** nad riadkami importujete alebo exportujete súbor `.midiseqpat.json`. Obsahuje nastavenia a vzory všetkých štyroch hlasov. Import nahradí hlasy v jednej operácii, ktorú vrátite jedným krokom späť, a sekvencér aj jeho kroky nechá nedotknuté.
