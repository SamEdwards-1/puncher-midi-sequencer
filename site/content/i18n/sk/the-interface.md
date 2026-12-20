---
title: Zorientujte sa
group: Začíname
description: Sekvencér určuje trasu. Mriežka drží noty. Hlasy z nich vytvoria prednes.
order: 3
---

## Okno {#the-window}

Okno tvorí jeden stĺpec: nastavenia **sekvencéra** v riadku navrchu, potom **mriežka**, **editor kroku**, **riadky vzorov** hlasov s nastaveniami otvoreného hlasu v jeho karte a **piano roll**, jedno pod druhým. Horný panel obsahuje ponuky Súbor a Upraviť, nastavenia, ovládanie prehrávania a tempo.

Stĺpec sa posúva ako celok. Riadok sekvencéra odíde z dohľadu ako prvý. Mriežka ostáva navrchu a pri posúvaní sa zmenšuje, kým piano roll narastá až na spodok okna.

![Hlavné oblasti aplikácie PUNCHER: sekvencér, mriežka s editorom kroku, pod nimi riadky vzorov a piano roll, a hlasy. Ktorúkoľvek snímku si môžete otvoriť a pozrieť zblízka.](/screenshots/midiseq.png)

## Editor kroku {#step-editor}

Editor kroku sedí pod mriežkou. Jeho hlavička ukazuje číslo, stupnicu, rýchlosť a noty vybraného kroku, s tlačidlami **Kopírovať**, **Prilepiť**, **Vyprázdniť** a so stavom kroku. Šípkou vľavo editor zbalíte na túto hlavičku, aby ostalo viac miesta pre riadky a piano roll. Rozbalený vypisuje noty na úpravu spolu so [skokom](/docs/jumps) kroku. Pozrite si [Kroky a mriežka](/docs/steps#notes).

## Nastavenia hlasu {#voice-settings}

Otvorte hlas — kliknite na niektorú z jeho bodiek alebo na jeho číslo a nástroj na začiatku jeho riadka — a jeho karta obsahuje jeho nastavenia: **Stlmiť** a **Sólo** vedľa názvu, potom lištu navrchu: čarovný prútik **Predvoľby**, potom jeho nastavenia v spojených skupinách — počet bodiek vzoru s rýchlosťou, pravidlom a velocity; jeho **Gate**, teda ako dlho každá nota znie; jeho transpozícia s prispôsobením stupnici — a jeho nástroj a MIDI kanál. Tam, kde je karta na všetko úzka, sú kanál a nástroj za tlačidlom **⋯** na konci lišty. Prútik otvorí panel **Predvoľby** hlasu pod jeho kartou: pomenované rytmy na výber, euklidovské ovládače a úpravy ako Obrátiť a Zdvojiť. Pozrite si [Predvoľby rytmov](/docs/voices#rhythm-presets). Na telefóne tlačidlo nastavení otvoreného hlasu otvorí jeho nastavenia v paneli. Pozrite si [Hlasy a vzory](/docs/voices).

![Každý hlas má vlastnú kartu. Nastavenia vybraného hlasu vypĺňajú panel pod kartami.](/screenshots/voice-tabs.png)

## Bodky vzoru {#pattern-dots}

Pod editorom kroku má každý hlas riadok **bodiek vzoru**: svoj rytmus. Štyri riadky zdieľajú šestnásť stĺpcov, takže ich bodky lícujú. Farebná bodka zahrá notu, sivá je tichá. Vyblednuté bodky ležia za koncom kratšieho vzoru. Kliknutím bodku prepnete a otvoríte jej hlas s možnosťami bodky, napríklad ratchetom, šancou a [podmienkou](/docs/voices#dot-conditions), v lište pod jeho bodkami. Pravým kliknutím, alebo dlhým stlačením na dotykovej obrazovke, otvoríte jej hlas bez prepnutia. Pás vyznačuje bodky, na ktoré krok dosiahne ([pásy rýchlosti](/docs/voices#pace-bands)), a šípky označujú hlasy, ktoré naraz hrajú tú istú notu ([kolízie](/docs/voices#collisions)). Číslo na pravom konci riadka, napríklad **2×** alebo **¼×**, udáva, koľkokrát sa jeho vzor v jednom kroku otočí.

Každý riadok začína číslom a nástrojom hlasu; kliknutím naň vyberiete a otvoríte kartu daného hlasu a ďalším kliknutím ju zatvoríte. Vedľa nich tlačidlo **Stlmiť** daný hlas stíši a **Sólo** ho prehrá samostatne. Šípky v záhlaví **Vzory** nad riadkami importujú a exportujú vzory všetkých štyroch hlasov. Pozrite si [Úprava vzoru](/docs/voices#pattern-dots).

![Štyri riadky vzorov, jeden pre každý hlas, a na začiatku každého jeho číslo, nástroj a tlačidlá Stlmiť a Sólo.](/screenshots/pattern-dots.png)

## Editor obálok {#envelope-editor}

Pod riadkami zobrazuje editor obálok vybraný krok ako piano roll nôt, ktoré hrajú hlasy. Zaberá celú šírku stĺpca a zvyšok jeho výšky. Jeho karty obsahujú dráhu dynamiky pre každý hlas, za nimi obálky CC daného kroku a modulované nastavenia. Stlačením **+** pridáte CC.

Na prácu s bodmi zvoľte **Upraviť**, **Kresliť** alebo **Mazať** a voľbou **Schody** alebo **Rampy** určíte, ako sa hodnota medzi nimi mení. **Mriežka** nastavuje, kam sa nové body prichytávajú. Pozrite si [Obálky velocity a CC](/docs/envelopes).

![Editor obálok s obálkou CC 74 v tvare rampy nad notami kroku.](/screenshots/envelope-editor.png)

## Úzke okná {#narrow-windows}

V užšom okne ostáva rozloženie rovnaké. Tam, kde riadku sekvencéra alebo lište otvoreného hlasu dochádza miesto, sa jeho ovládače schovajú za tlačidlo **⋯** na jeho konci jeden po druhom, najmenej používané ako prvé, namiesto zalomenia na ďalšie riadky.

## Na telefóne {#phone}

Pod 768 px sú karty **Mriežka** a **Krok**. Horný panel si ponecháva jednu ponuku s príkazmi Súbor a Upraviť, importom a exportom vzorov, nastaveniami a pomocníkom, vedľa ovládania prehrávania.

- **Mriežka** ukazuje mriežku a jej tlačidlá akcií. Dlhým stlačením kroku otvoríte jeho ponuku. Nad mriežkou jeden riadok zhŕňa nastavenia sekvencéra: veľkosť, rýchlosť, smer, slučku, stupnicu a transpozíciu. Klepnutím naň otvoríte hárok **Sekvencia**, ktorý má všetky nastavenia z riadka sekvencéra, pričom stupnice nájdené v notách sú štítky pod stupnicou.
- **Krok** ukazuje editor kroku zbalený na hlavičku, otvorený hlas ako dva riadky po osem bodiek, ostatné hlasy ako malé bodky a piano roll.
- Klepnutím na bodku ju prepnete a otvoríte na nej jej hlas. Dlhým stlačením bodky otvoríte jej hlas bez prepnutia. Prstom ťahajte cez bodky hlasu a všetky namaľujete tak, ako sa zmenila prvá; nič sa pritom neotvorí. V otvorenom hlase podržte bodku a potom ťahajte po riadku, aby ste namiesto toho [vybrali bodky](/docs/voices#select-dots).
- Klepnutím na notu v piano rolli zablikne bodka, ktorá ju hrá.
- Keď je vybraná bodka, lišta naspodku ju pomenuje. **Možnosti** otvoria všetky možnosti bodky v hárku.
- Karta otvoreného hlasu zhŕňa jeho nastavenia vedľa jeho názvu. Tlačidlo nastavení vedľa **Stlmiť** a **Sólo** ich otvorí všetky v hárku: rýchlosť, vzor, pravidlo, velocity, gate, transpozíciu a prispôsobenie stupnici, MIDI kanál a nástroj.
- Prútik vedľa neho otvorí **Predvoľby** hlasu v hárku: **Predvoľba** otvorí zoznam pomenovaných rytmov vo vlastnom hárku a výber niektorého nastaví bodky hneď. Pod ním sú euklidovské ovládače, rýchlosť hlasu a úpravy. Pozrite si [Predvoľby rytmov](/docs/voices#rhythm-presets).

![Telefón: karta Mriežka, karta Krok s hlasom 1 otvoreným ako dva riadky po osem bodiek a hárok možností jeho siedmej bodky.](/screenshots/phone.png)

## Prehrávanie a tempo {#transport}

**Prehrať** spustí sekvenciu od vybraného kroku, alebo od začiatku rozsahu slučky, ak je tento krok mimo neho. **Odposluch kroku** ostáva vypnutý, kým sa sekvencia nezastaví. **Nahrávať** pripraví nahrávanie z MIDI vstupu, počnúc vybraným krokom. Tempo nastavíte v rozsahu **20 až 400 BPM** písaním, zvislým ťahaním alebo tlačidlami mínus a plus.

Ak nič nepočujete alebo nemôžete nahrávať, prečítajte si oznámenie v ľavom dolnom rohu (presunie sa vľavo hore, keď by zakrývalo ovládač, na ktorom ste; Escape ho zavrie). Hlási chýbajúce smerovanie, chýbajúce vstupy, načítavanie syntetizátora a prehliadač bez Web MIDI.

## Úprava hodnôt {#editing-values}

Číselné ovládače podporujú písanie, tlačidlá mínus a plus aj zvislé ťahanie. Pomalé ťahanie robí malé zmeny, rýchlejšie prejde väčšiu časť rozsahu. Celé ťahanie sa vráti jedným krokom späť.

**Upraviť → Späť** a **Znova** fungujú aj pre úpravy krokov, nahrané zábery a importy MIDI.
