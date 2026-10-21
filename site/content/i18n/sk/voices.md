---
title: Hlasy a vzory
group: Tvorba sekvencie
description: Dajte tým istým notám štyri rôzne rytmy, polohy a nástroje.
order: 6
---

## Štyri nezávislé hlasy {#independent-voices}

Každý má tempo bodov, **Gate** (podiel znejúcej noty na trvaní bodu), pravidlo, transpozíciu, [prispôsobenie stupnici](/docs/scales#scale-fit), dynamiku, MIDI kanál a vzor. Syntetizátor má aj nástroj. Odkaz pri **Nástroji** priradí všetkým nástroj vybraného hlasu a spojí ich zmeny.

Sekvencer vyberá akord. Každý aktívny bod vyberie jednu notu podľa **Pravidla**. Bez nôt mlčí; pri jednej ju hrajú všetky pravidlá.

![Hlas 4 otvorený na bode 4, nastavenia nad vzorom a možnosti bodu pod ním. Ostatné hlasy zostávajú viditeľné.](/screenshots/voices.png)

## Zapnutie a Sólo {#enable-and-solo}

**Zapnutý** je uložený prepínač na začiatku nástrojov patternu nad bodkami. Jeho ozubené koliesko pripája CC automatizáciu, ktorá sa číta pri každej bodke.

**Stlmiť** (pôvodná ikona reproduktora) dočasne stíši hlas bez zmeny zapnutia či automatizácie. Noty zostávajú viditeľné s prerušovaným obrysom. Stlmenie sa neukladá do patchu a neovplyvňuje export.

Presety sú v skupine s dĺžkou patternu, tempom, pravidlom a dynamikou. Oba panely nástrojov zostávajú na jednom riadku. Pri zúžení karty sa ovládanie postupne presúva do **⋯**: najprv úpravy bodiek, potom podmienka, pravdepodobnosť, opakovanie, dynamika, akcent a artikulácia. Obrázok používa presety Dotted eighths, Quarters legato, Habanera a Sustained na zobrazenie viazaných a držaných nôt.

**Sólo** (slúchadlá) je samostatný prepínač na počúvanie. Izoluje jeden hlas bez zmeny zapnutia hlasov. Prepnite Sólo na iný hlas alebo ho stlačte znova, aby ste počuli všetky zapnuté hlasy. Vypnutý hlas zostane tichý, kým ho nezapne prepínač alebo automatizácia. Zmeny zapnutia počas Sóla zostanú zachované aj po jeho vypnutí. Sólo sa neautomatizuje ani neukladá do patchu a nemení export MIDI ani audia.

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

Vzor má **1–16 bodov**. Kliknutím alebo ťuknutím bod vyberiete a otvoríte jeho hlas bez zmeny rytmu. Ďalší klik alebo ťuk na vybraný bod ho zapne či vypne. Pravý klik alebo podržanie iba vyberá. Karta má hore nastavenia, pri číslovaných bodoch dĺžku a dole možnosti: zapnutie, artikuláciu, akcent, dynamiku, ratchet, pravdepodobnosť, podmienku. Kopírovať, prilepiť, posunúť, vymeniť, vložiť, reset sú vpravo alebo v **⋯**. Okrem akcentu a dynamiky majú možnosti pri ukázaní koliesko [modulácie](/docs/modulation#dot-options); aj nastavenia hlasu okrem dynamiky, pri Zapnutý pre aktiváciu. Ratchet opakuje vnútri bodu, pravdepodobnosť a [podmienky](#dot-conditions) rozhodujú o hraní.

Iný bod vyberiete klikom, pravým klikom, šípkami, Home či End. Zatvoriť alebo Esc zavrie kartu. Ostatné hlasy malé hneď ukazujú zmeny. Rolka orámuje noty bodu a prvú označí číslom, notou a dynamikou. Na telefóne **Možnosti** dole otvoria list. Pozri [telefón](/docs/the-interface#phone).

Ratchet delí bod, pravdepodobnosť ho vypĺňa pomerne, akcent mení veľkosť, podmienka značí roh, držanie a väzba spájajú ďalší bod. **Držanie** ignoruje Gate a hrá celý bod, na konci uvoľní pre nový úder. **Väzba** odloží note-off: rovnaká nota pokračuje, pri inej začne ďalšia pred koncom starej pre glide. Rolka kreslí pri držaní tvrdý koniec a pri väzbe oblúčik. Číslo či nástroj otvárajú a zatvárajú hlas bez zmeny rytmu.

## Zarovnanie s rolkou {#against-the-roll}

Šípky pri zatvorení natiahnu dráhy na celú šírku rolky a body na časy ich nôt. Krátky vzor sa opakuje, začiatky majú farebnú prerušovanú čiaru a za bodmi pokračuje mriežka i tienenie dôb. Zoom a posun sledujú pravítko. Opakovaný bod je stále ten istý: klik ho vyberie, ďalší ho prepne vo všetkých opakovaniach, šípky idú časovým poradím. Ostatné hlasy ukazujú iba čísla.

Otvorený zostáva jeden hlas: rozšírenie ostatné zavrie, otvorenie iného zavrie predošlý. Vnútorné šípky alebo Esc vrátia stĺpce; ďalší Esc zavrie hlas. Aj zatvorenie vráti stĺpce. Na telefóne zostávajú vždy.

## Predvoľby rytmov {#rhythm-presets}

**Prútik** pred **Vzorom** otvorí panel pod kartou, alebo nad ňou, ak je tam viac miesta. Body zostávajú viditeľné. Esc alebo klik mimo zavrie, okrem vlastných bodov a prázdnej plochy karty, aby sa dali [vyberať body](#select-dots). Každá zmena má jedno Späť.

**Predvoľba** pomenuje zhodný rytmus, inak **Vlastné**. **Perkusie** obsahujú Bicie, Clave a latin, Polymetre a Variácie; **Melódia** Pulzy a Frázy; nakoniec sú [vlastné](#custom-presets). Riadok ukazuje body, tempo a prípadné pravidlo. Myš či šípky skúšajú prerušovaný náhľad s pásom tempa, odchod vráti body. Klik/Enter použije body, dĺžku, tempo a pravidlo, ak je uvedené. Pozri [tabuľku](#preset-table).

Koliesko na konci aktuálneho riadka je všade tá istá [modulácia predvoľby](/docs/modulation#pattern-automation). Tab zo zoznamu ju zameria.

Na telefóne prútik otvorí list a pole predvoľby ďalší zoznam s okamžitou aplikáciou. Koliesko je na zaškrtnutom riadku aj na poli. Pozri [telefón](/docs/the-interface#phone).

## Vlastné predvoľby {#custom-presets}

**Uložiť aktuálny vzor ako predvoľbu** vpravo od Úderov, Dĺžky a Otočenia uloží presné body so všetkými možnosťami, aktívny počet a tempo. Zadajte názov pod riadkom a **Uložiť**/Enter; Esc alebo Zrušiť odíde. Pribudne zaškrtnutá na konci Vlastné. Skúšajte, použite na hlas alebo [výber](#select-dots), prípadne ako hodnotu [modulácie](/docs/modulation#pattern-automation). Pravidlo neukladá, ponechá hlasu jeho vlastné.

**Vymazať** je na konci riadka pri koliesku. Uloženie i zmazanie má jedno Späť. Patch má najviac 16, pre ďalšiu jednu odstráňte.

Patria patchu a ukladajú sa s ním, takže aj obálky znejú rovnako inde. Nový patch nemá žiadnu. Zmazaná hodnota v obálke hrá nakreslené body. Neskôr uložená použije ďalšie nepoužité miesto, nie zmazané, až po využitie všetkých 16.

## Výber bodov {#select-dots}

Ťahajte obdĺžnik v paneli Vzory mimo ovládačov: z bodu, vedľa krátkeho vzoru, z prázdnej karty či medzi dráhami. Vyberá jednu dráhu vrátane vyblednutých bodov za koncom vzoru: začiatkovú; mimo dráhy otvorenú, ak ju zasiahne, inak najbližší zasiahnutý riadok k začiatku. Krúžok otvoreného bodu zmizne a počas ťahania ho dostanú vybrané. Zavretý hlas sa po pustení otvorí na prvom. Bez dosiahnutia ďalšieho bodu ide o klik. **Shift + klik / šípky / Home / End** vyberá od otvoreného. Na telefóne myš začína medzi bodmi; prst podrží bod otvoreného hlasu a ťahá.

Možnosti ukazujú počet a menia zapnutie, artikuláciu, akcent, dynamiku, ratchet, pravdepodobnosť či podmienku naraz. Rozdielne hodnoty sú **Zmiešané**, prázdny zoznam či bez voľby; zmiešaný vypínač zapne všetky. Dynamika ukáže rozsah (89–99): tlačidlá, ťah či šípky posunú všetky rovnako, zadanie presunie minimum. Kolieska nie sú, CC riadi jeden bod. Prilepenie a reset platia na všetky, kopírovanie a presuny čakajú na jeden bod.

Panel píše **Len na 4 vybrané body**. Náhľad i aplikácia vezmú príslušné pozície predvoľby opakovanej cez vzor, iba vo výbere. Dĺžka, tempo, pravidlo sa nemenia. Úpravy spracujú výber ako vzor; Zdvojiť/Polovica vyplnia výber bez zmeny dĺžky. Euklidovské hodnoty vždy kreslia celý vzor.

Klik, pravý klik, šípky bez Shift alebo podržanie vyberú jeden bod. **Všetky body**, Esc aj zavretie hlasu zrušia skupinu.

![Panel predvolieb hlasu 1 so zvýrazneným Son clave 3–2 a prerušovaným náhľadom bodov, euklidovskými ovládačmi, tempom a úpravami vzoru.](/screenshots/presets.png)

## Euklidovské rytmy a úpravy {#euclidean}

**Údery, Dĺžka, Otočenie** rozložia údery čo najrovnomernejšie na danú dĺžku a otočia ich. Vychádzajú z aktuálnych bodov a ihneď ich prekreslia. E(3, 8) je tresillo.

Predvoľba, tri hodnoty aj Tempo bodov majú koliesko. Predvoľba zmení iba body začínajúce pri inej hodnote na jeden obeh, nikdy tempo. Euklidovské hodnoty platia celý krok; tieto režimy nemožno modulovať spolu. Pôvodné body sa zachovajú a bez obálky hrajú. Pozri [automatizáciu](/docs/modulation#pattern-automation).

Potom je **Tempo bodov**, rovnaké ako hore, a **Úpravy**:
| Úprava | Účinok |
| --- | --- |
| Obrátiť | Hrá odzadu |
| Invertovať | Vymení zapnuté a vypnuté |
| Zrkadliť | Druhá polovica je prvá odzadu |
| Zdvojiť | Každý bod dvakrát, najviac 16 |
| Polovica | Každý druhý |
| Náhodne | Premieša, počet aktívnych zachová |
| Vyčistiť / Vyplniť | Všetky vypne / zapne |

Body nesú možnosti a držané noty zostanú spojené, ak body zostanú vedľa seba. Posledný riadok uvádza počet aktívnych, euklidovský rytmus, predvoľbu a počet bodov dosiahnutých krokom.

## Vstavané predvoľby {#preset-table}

● hrá, ○ mlčí, – drží predchádzajúcu notu. Predvoľba nastaví tempo bodov a vlastné pravidlo, ak ho má; inak ponechá pravidlo hlasu.

| Predvoľba | Skupina | Body | Tempo bodov | Pravidlo |
| --- | --- | --- | --- | --- |
| Rovné štvrte | Bicie | ● ○ ○ ○ ● ○ ○ ○ ● ○ ○ ○ ● ○ ○ ○ | Šestnástinová |  |
| Backbeat | Bicie | ○ ○ ○ ○ ● ○ ○ ○ ○ ○ ○ ○ ● ○ ○ ○ | Šestnástinová |  |
| Osminový hi-hat | Bicie | ● ○ ● ○ ● ○ ● ○ ● ○ ● ○ ● ○ ● ○ | Šestnástinová |  |
| Boom bap | Bicie | ● ○ ○ ○ ○ ○ ○ ● ○ ○ ● ○ ○ ○ ○ ○ | Šestnástinová |  |
| Šejker | Bicie | ● ● ● ○ ● ● ● ○ | Šestnástinová |  |
| Son clave 3–2 | Clave a latino | ● ○ ○ ● ○ ○ ● ○ ○ ○ ● ○ ● ○ ○ ○ | Šestnástinová |  |
| Rumba clave | Clave a latino | ● ○ ○ ● ○ ○ ○ ● ○ ○ ● ○ ● ○ ○ ○ | Šestnástinová |  |
| Tresillo | Clave a latino | ● ○ ○ ● ○ ○ ● ○ | Šestnástinová |  |
| Cinquillo | Clave a latino | ● ○ ● ● ○ ● ● ○ | Šestnástinová |  |
| Bossa nova | Clave a latino | ● ○ ○ ● ○ ○ ● ○ ○ ○ ● ○ ○ ● ○ ○ | Šestnástinová |  |
| Cáscara | Clave a latino | ● ○ ● ○ ● ● ○ ● ○ ● ○ ● ● ○ ● ○ | Šestnástinová |  |
| Päť proti štyrom | Polymetre | ● ○ ● ○ ● | Šestnástinová |  |
| Sedem | Polymetre | ● ○ ● ○ ● ● ○ | Šestnástinová |  |
| Cval (osminové trioly) | Polymetre | ● – ● ● – ● ● – ● ● – ● | Osminová triola |  |
| Ghost noty | Variácie | ● ○ ● ○ ● ○ ● ● ● ○ ● ○ ● ○ ● ● | Šestnástinová |  |
| Prechod každý štvrtý | Variácie | ● ○ ○ ○ ● ○ ○ ○ ● ○ ○ ○ ● ● ● ● (body 14–16 pri 4:4) | Šestnástinová |  |
| Každá bodka | Pulzy | ● ● ● ● ● ● ● ● | Šestnástinová |  |
| Štvrťové | Pulzy | ● ● ● ● | Štvrťová |  |
| Medzidoby | Pulzy | ○ ● ○ ● ○ ● ○ ● | Osminová |  |
| Každá tretia | Pulzy | ● ○ ○ | Šestnástinová |  |
| Držaný tón | Frázy | ● – – – | Štvrťová |  |
| Štvrťové legato | Frázy | ● – ● – ● – ● – | Osminová |  |
| Osminy s bodkou | Frázy | ● – – ● – – ● – – ● – – ● – – ○ | Šestnástinová |  |
| Charleston | Frázy | ● – – ● – ○ ○ ○ | Osminová |  |
| Habanera | Frázy | ● – – ● ● – ● – | Šestnástinová |  |
| Pedál a odpoveď | Frázy | ● – – – ○ ● ● ● | Osminová | Okraje |
| Beh arpeggia | Frázy | ● ● ● ● ● ● ● – | Šestnástinová | Nahor |
| Výzva a pauza | Frázy | ● ● ○ ● – ○ ○ ○ | Osminová |  |

## Podmienky bodov {#dot-conditions}

**Podmienka** určí, pri ktorom prechode bod hrá. Návšteva je jeden prechod, raz za obeh. Cykly sú ako podmienené triggery Elektron; okrem Vždy majú značku v rohu.

Podmienka aj **Pravdepodobnosť** musia uspieť. Menu ukáže osem prechodov ako tabuľka, s cyklami [skokov](/docs/jumps#rules).
| Podmienka | Typ | Kedy hrá | Prechody 1–8 |
| --- | --- | --- | --- |
| Vždy | Stále | Každý | ● ● ● ● ● ● ● ● |
| 2:2 | Druhý z dvoch | 2, 4, 6, 8… | ○ ● ○ ● ○ ● ○ ● |
| 3:3 | Tretí z troch | 3, 6, 9, 12… | ○ ○ ● ○ ○ ● ○ ○ |
| 4:4 | Štvrtý zo štyroch | 4, 8, 12, 16… | ○ ○ ○ ● ○ ○ ○ ● |
| 5:5–8:8 | Posledný z piatich až ôsmich | 8:8 raz za osem | ○ ○ ○ ○ ○ ○ ○ ● (8:8) |
| 1x | Raz áno, raz nie | Strieda | ● ○ ● ○ ● ○ ● ○ |
| 2x | Dvakrát áno, raz nie | Dve potom pauza | ● ● ○ ● ● ○ ● ● |
| 3x | Trikrát áno, raz nie | Tri potom pauza | ● ● ● ○ ● ● ● ○ |
| 4x–7x | Štyri až sedem áno, raz nie | 7x vynechá iba ôsmy | ● ● ● ● ● ● ● ○ (7x) |
| Last | Sleduje predošlý | Hrá len ak hral predošlý bod, aj s jeho pravdepodobnosťou | Podľa predošlého |
| Not last | Opak | Hrá ak predošlý nehral, pre náhradné odpovede | Podľa predošlého |

Last a Not last pri bode s nízkou pravdepodobnosťou vytvoria premenlivé obehy.

## Kde krok začína {#pattern-phase}

Vzory pokračujú cez kroky. Pri takte na krok a osminovom hlase má 16-bodový vzor body 1–8 v prvom, 9–16 v druhom kroku. **Synchronizovať hlasy** ich reštartuje každý krok.

Rolky a dynamika ukazujú tie isté noty. Zastavené či pozastavené zvýraznia notu alebo značku pod myšou a nad bodom poskočí nota tempa hlasu: šestnástina, bodkovaná osmina či modulované tempo. Ukázanie na bod orámuje jeho noty v rolke.

## Body dosiahnuté krokom {#pace-bands}

Tienený **pás** má dĺžku tempo kroku delené tempom bodu: pri jednom takte šestnástiny 16 bodov, osminy 8, štvrťové 4, polové 2. Nikdy nepresiahne vzor.

Vpravo je počet obehov **1×, ½×, 2⅔×**. Dlhý zlomok sa zaokrúhli, tooltip dá presný.

Pri zastavení sleduje editor, pri hraní znejúci krok. Obe tempá i modulovaná dĺžka a tempo ho okamžite zmenia.

![Prvý krok jedného taktu dosiahne 16, 8, 4 a 2 body.](/screenshots/pace-bands.png)

## Keď sa pás zalomí {#band-wraps}

Vzory pokračujú cez kroky, takže každý pás začína tam, kde predchádzajúci krok skončil. Keď pás presiahne koniec vzoru, rozdelí sa na dve časti: jedna siaha po poslednú bodku a zvyšok pokračuje od bodky 1. Konce v mieste rozdelenia sú hranaté.

Tu hlas 2 hrá osminové noty z 12-bodkového vzoru. Krok 1 dosiahne na bodky 1–8, takže krok 2 zahrá bodky 9–12 a potom 1–4. So zapnutou voľbou **Synchr. hlasy** začína každý krok znova od bodky 1.

![Krok 2 tej istej sekvencie. Pás hlasu 2 sa delí na bodky 9–12 a 1–4; hlasy 3 a 4 sa posunuli na bodky 5–8 a 3–4.](/screenshots/pace-bands-wrap.png)

## Hlasy na rovnakej note {#collisions}

Ak viac hlasov hrá rovnakú klávesu súčasne, vpravo dole pri bodoch sú **ikony prepojenia**, každá kolízia vlastnou farbou. Opakovanie vo vlastnom hlase nie je kolízia. Platí pre krok v editore.

Výber označeného bodu zväčší kolidujúce body na 1,615-násobok bežnej veľkosti bez kruhu výberu. Po zmene alebo zrušení výberu sa vrátia na bežnú veľkosť. Ikony prepojenia zostávajú nehybné a rovnako veľké v otvorených aj zbalených vzoroch. Tooltip ukáže klávesu a ostatné hlasy.

Poltaktové C4–E4–G4 hrá hlas 1 vzostupne v šestnástinách a hlas 2 najnižšiu notu v osminách. Prvé body znejú C4 spolu (červená); siedmy prvého sa vráti na C4 so štvrtým druhého (žltá).

![Dve kolízie C4 medzi hlasmi 1 a 2 sú červené a žlté.](/screenshots/collision-dots.png)

## Kolízie v rolke {#collisions-piano-roll}

Rolka pod dráhami ukáže časovo prekrývané rovnaké klávesy vo farbách hlasov. Obmedzte klaviatúru na použité klávesy pre bližší pohľad.

Bod pod myšou orámuje svoje noty. Tu je otvorená **Dynamika** hlasu 2 a prvý bod: jeho C4 hrá s prvým C4 hlasu 1. V polovici druhej doby stretne štvrté C4 druhého siedmy bod prvého.

![Prvý bod hlasu 2 pod myšou orámuje svoje C4 súčasné s hlasom 1.](/screenshots/collisions.png)

## Opätovné použitie hlasov {#reuse-patterns}

Šípky na hlavičke **Vzory** nad dráhami importujú/exportujú `.midiseqpat.json` so všetkými nastaveniami a vzormi štyroch hlasov. Import nahradí hlasy jedným Späť, sekvencer a kroky nechá.
