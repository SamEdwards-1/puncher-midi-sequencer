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
