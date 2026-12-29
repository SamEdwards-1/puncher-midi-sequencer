---
title: Kroky a mriežka
group: Tvorba sekvencie
description: Zadávajte noty, nastavte slučku a zvoľte, ako sekvencér prechádza mriežkou.
order: 5
---

## Výber kroku {#select-a-step}

Pod klaviatúrou stupnice alebo v **Nastavenia → Vzhľad** zapnite **Avatary krokov**. Obsah každého neprázdneho kroku určuje vzor a farbu z témy. **Animovať** rozhýbe práve hraný krok. Obe možnosti sú predvolene vypnuté. Obmedzenie pohybu zastaví animáciu.

Tesne pred skokom prerušovaný obrys označí východiskový aj cieľový krok. Po skoku sa obe značky vyplnia a zostanú tak počas celého kroku.

Klik zobrazí noty a so **Skúšaním kroku** ich aj zahrá. Pri prehrávaní krok s obsahom zaradí ako nasledujúci; prázdny len vyberie. Pri nahrávaní mení cieľ. Kópia vybraného kroku vpravo v riadku sekvencera na počítači umožní opätovné vypočutie aj mimo zobrazenia mriežky.

Skúšanie tiež sleduje prehrávanie v editore; vypnite ho pre ponechanie jedného kroku.

![Plné kroky majú obsah, farebné páry sú skoky. Vybraný je krok 8.](/screenshots/grid.png)

## Čítanie nôt cez Radar {#radar}

Na kartách nad krokmi si vyberte **Mriežka**, **Tóny**, **Intervaly**, **Vedenie hlasov**, **Rozloženie** alebo **Harmónia**. Najprv sa otvorí mriežka. Medzi kartami sa môžete presúvať šípkami. Výber, použité úpravy, prehrávanie aj história vrátenia zostávajú zachované. Na malej obrazovke je detail pod grafom.

- **Tónové triedy (Pitch classes)** majú C hore a spájajú noty v smere hodinových ručičiek. **Chromaticky / Kvinty (Chromatic / Fifths)** volí poradie po poltónoch alebo čistých kvintách. Oktávové zdvojenia zdieľajú bod; jeden tón je bod, dva tvoria čiaru. Ďalší krúžok označuje základný tón akordu. Farba a škrtnutie označujú tóny mimo zvolenej stupnice; bez stupnice nie sú výnimky. Detail vypíše tóny spoločné s predchádzajúcim krokom a výnimky zo stupnice.
- **Intervaly (Intervals)** počítajú dvojice rôznych tónových tried na šiestich osiach, od 1 do 6 poltónov. Každá dvojica používa kratšiu vzdialenosť: čistá kvinta sa počíta ako 5, spolu s čistou kvartou. Oktávové zdvojenia nepridávajú dvojice a každý tritón sa počíta raz. Vyberte počet na zobrazenie presných dvojíc nôt. Rovná sa označuje kroky s rovnakými šiestimi počtami; **Dm7** a **Am7** sa zhodujú napriek rôznym základným tónom. Rovnaké počty neurčujú jediný akord. Prázdne kroky a kroky s jedinou tónovou triedou nemajú dvojice a nezhodujú sa.
- **Vedenie hlasov (Voice leading)** porovnáva susedné kroky v **poradí mriežky**, bez ohľadu na skoky či smer prehrávania. Prvý krok porovnáva s posledným v aktívnej veľkosti. Noty vrátane oktávových zdvojení zoradí zdola nahor a páruje podľa poradia. Dlhšie lúče znamenajú väčší súčet pohybu v poltónoch; detail uvádza držané noty a každé stúpanie či klesanie. Pomlčky, preskočené kroky, chýbajúce noty a rozdielne počty nôt prerušia čiaru namiesto naznačenia nulového pohybu. Dlhšie sekvencie majú strany s najviac 16 voliteľnými krokmi; porovnania pokračujú cez hranice strán.

V C dur skúste na kroku 13 **F3 A3 C4 E4** a na kroku 14 **F3 G#3 C4 D4**. Tónové triedy označia G# mimo stupnice a spoločné F a C. Vedenie hlasov ukáže dve držané noty a klesnutia o jeden a dva poltóny, spolu tri. **Prehrať v kontexte (Play in context)** prehrá uložené noty predchádzajúceho a vybraného kroku cez skutočný prehrávač s bežnými vzormi hlasov a limitmi nôt; je dostupné pri platných porovnaniach. Aj **Skúšanie kroku** funguje v Radare.

Diagramy analyzujú všetky uložené noty vrátane tých nad limitom prehrávania. Prázdne kroky, pomlčky, preskočené kroky a kroky iba s CC si ponechávajú označenia stavu. Pohľad mení čítanie sekvencie; nastavenia hlasov naďalej určujú, čo počujete.

Vo **Vedení hlasov** porovnajte vybraný krok s oboma susedmi. Podiel spoločných tónov v rovnakej oktáve sa počíta z väčšieho počtu tónov v dvojici akordov. Ak trojzvuk a štvorzvuk zdieľajú dva tóny, výsledok je 50 %. Napätie závisí od intervalov v akorde.

Na karte **Rozloženie** skúste C3 G3 B3 E4. Rozpätie od najnižšieho po najvyšší tón je 16 poltónov. Keď znížite E4 o oktávu, rozpätie klesne na 11 a horná melódia prechádza cez B3.

Na karte **Harmónia** sa jas v durovej tónine počíta z priemernej polohy rôznych tónových tried na kvintovom kruhu. V C dur získa akord za G v base, prítomnosť B a prítomnosť F po jednom bode príťažlivosti k tónike. Chromatickosť udáva podiel tónových tried mimo vybranej stupnice.

Ťahaním koncov rozsahu pod kruhom zmeníte počet krokov. Potiahnutím stredu rozsah posuniete. Prerušovaná čiara smeruje k ďalšiemu kroku. **Zobraziť skoky** ukáže možné trasy. Vypočujte si cieľ bez zmeny pravidla. Po zastavení prehrávania a nahrávania upravte tóny v strednom stĺpci klavírnej mriežky. Vypočujte si ich so susednými akordmi. Návrh zrušíte klávesom Esc a použitú zmenu vrátite jediným krokom.

Postupujte zhora v smere hodinových ručičiek, jeden krok na každom lúči. Jas siaha od −6 kvínt na vnútornom kruhu po +5 na vonkajšom. Hranica kruhu používa −6 namiesto +6 pre tú istú tónovú triedu.

Signál rozvedenia je tón, ktorý naznačuje, ako môže napätie ustúpiť. Každý zvýraznený signál pridá jeden bod, aj keď sa tón opakuje vo viacerých oktávach. Šípky ukazujú možné pohyby. Skóre určuje iba aktuálny akord.

**Vrchný hlas** · Absolútna výška, MIDI 0–127. Krížiky označujú chýbajúce tóny; susedné tóny môžu byť mimo stránky.

## Výpočet napätia {#tension}

Zastavte prehrávanie a vo vedení hlasov potiahnite bod kroku. Pohyb závisí od predošlého akordu. Napätie určujú len intervaly vo vybranom akorde. Pred použitím si zmenu vypočujte.

Oktávové zdvojenia vynechajte. Malá sekunda, veľká septima a tritón pridajú po 2 body, veľká sekunda a malá septima po 1 bode. Ostatné dvojice majú 0 bodov. Cmaj7 má 2 body za B–C, C7 má spolu 3.

## Chromatickosť {#chromaticism}

Chromatickosť udáva podiel tónov akordu mimo zvolenej stupnice. Rovnaký tón v rôznych oktávach sa počíta iba raz.

Začnite hore a čítajte kroky v smere hodinových ručičiek, jeden na každom lúči. Na vnútornom kruhu sú všetky tóny v stupnici (0 % mimo nej), na vonkajšom sú všetky mimo nej (100 %).

V príklade E♭ nahradí E. Jeden z troch tónov je tak mimo stupnice.

![V C dur má C E G skóre 0 %. Pri zmene E na E♭ stúpne skóre na 33 %.](/screenshots/chromaticism.png)

## Viac krokov naraz {#select-several}

**Shift + klik** vyberie rozsah od aktuálneho kroku. Alebo ťahajte obdĺžnik z priestoru medzi krokmi či okolo nich. Zo samotného kroku sa nezačína, lebo ťahanie von exportuje MIDI. Editor ukazuje prvý vybraný krok.

Pravý klik či dlhé podržanie otvorí menu. Menu, **Kopírovať, Prilepiť, Vyčistiť** aj **Ctrl + C / V** pôsobia na skupinu. Pravý klik v skupine ju zachová, mimo vyberie iba nový krok.

- Kopírovanie zachová poradie. Prilepenie skupiny vloží kroky na vybranom mieste a ďalšie posunie; jeden krok cieľ prepíše. Vložené kroky sa vyberú.
- **Vložiť pred / za** pridá toľko prázdnych krokov, koľko je vybraných.
- **Zmeniť na pomlčku / Preskočiť** zmení stavy. Prázdny krok, ktorý nie je pomlčka, nemá čo kopírovať či vymazať, preto sú tieto dve voľby vypnuté.
- **Exportovať krok ako MIDI** uloží zobrazený krok ako [export kroku](/docs/export).
- **Vyčistiť** vyprázdni obsah, pokiaľ všetky vybrané nie sú pomlčky; **Vymazať** kroky odstráni a uzavrie medzery.

Každá operácia má jedno Späť. Skok vnútri kópie smeruje na kópiu cieľa s vlastnou farbou; skok von ponechá cieľ. Cieľ má vpravo dole zarovnané ikony prichádzajúcich skokov v ich farbách.

Prázdny krok medzi krokmi s notami má namiesto čísla ikonu pomlčky. Mení sa len vzhľad.

## Úprava nôt {#notes}

Hlavička ukazuje krok a noty; šípka vľavo zbalí editor na hlavičku alebo ho otvorí.

Klaviatúra zvýrazní všetky tóny uložené v kroku, aj keď je ich hlas vypnutý alebo počet tónov prekračuje limit prehrávania. Tóny z rôznych oktáv zobrazí v jednej oktáve. Tón mimo vybranej stupnice označí červenou farbou a šikmou čiarou. Bodka označuje základný tón. Pod označením **Akord** sa zobrazí napríklad **Am** alebo **C/E**, ak je najnižším tónom E. Ak tóny netvoria známy akord, zobrazia sa ich názvy. Keď krok neobsahuje žiadne tóny, klaviatúra zosivie.

**+ Pridať notu** umožní zadanie či krokovanie názvu. `G#5` určí výšku i oktávu, `D` ponechá oktávu. Transponujte notu alebo akord o poltón či oktávu. Kopírovať, Prilepiť, Vyčistiť sa týkajú vybraného kroku.

**Noty na krok**, 1–4, obmedzí aktívne noty. Zníženie nadbytočné iba stlmí a zosivie; **Orezať na limit** ich odstráni.

## Trasa a časovanie {#sequencer-settings}

| Nastavenie | Účinok |
| --- | --- |
| Veľkosť | 1–64; kroky za hranicou zostanú. |
| Tempo krokov | 16 taktov až triola dvaatridsatinovej noty. Nad jeden takt sú všetky párne počty po 16, označené rímsky: II až XVI. |
| Smer | Vpred, vzad, striedanie, Náhodne, Náhodne+. |
| Náhodne+ | Iný než predošlý krok. |
| Slučka: Nahrané | Po posledné noty, CC alebo pomlčku. |
| Všetko | Celá mriežka. |
| Vlastné | Po zvolený koniec. |
| Synchronizovať hlasy | Každý krok začne vzor od prvého bodu. |

![Časovanie a trasa sekvencera sú nezávislé od hlasov.](/screenshots/sequencer.png)
