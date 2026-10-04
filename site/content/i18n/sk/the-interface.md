---
title: Zorientujte sa
group: Začíname
description: Sekvencér určuje trasu. Mriežka drží noty. Hlasy z nich vytvoria prednes.
order: 3
---

## Okno {#the-window}

Panel **Sekvencér** je vľavo, **mriežka a editor kroku** sú v strede a **Hlasy** vpravo. Horný panel obsahuje ponuky Súbor a Upraviť, nastavenia, ovládanie prehrávania a tempo.

![Tri hlavné oblasti aplikácie PUNCHER: sekvencér, kroky a hlasy. Ktorúkoľvek snímku si môžete otvoriť a pozrieť zblízka.](/screenshots/midiseq.png)

## Karty hlasov {#voice-tabs}

Panel **Hlasy** má kartu pre každý zo štyroch hlasov, označenú farbou hlasu. Vyberte kartu a upravte daný hlas: či hrá, jeho rýchlosť, dĺžku nôt a pravidlo, transpozíciu a prispôsobenie stupnici, velocity a MIDI kanál, nástroj a počet bodiek vo vzore. Pozrite si [Hlasy a vzory](/docs/voices).

![Každý hlas má vlastnú kartu. Nastavenia vybraného hlasu vypĺňajú panel pod kartami.](/screenshots/voice-tabs.png)

## Bodky vzoru {#pattern-dots}

Pod nastaveniami hlasov má každý hlas riadok **bodiek vzoru**: svoj rytmus. Farebná bodka zahrá notu, sivá je tichá. Vyblednuté bodky ležia za koncom kratšieho vzoru. Kliknutím bodku prepnete a pravým kliknutím otvoríte jej možnosti, napríklad ratchet, šancu a [podmienku](/docs/voices#dot-conditions). Pás vyznačuje bodky, na ktoré krok dosiahne ([pásy rýchlosti](/docs/voices#pace-bands)), a šípky označujú hlasy, ktoré naraz hrajú tú istú notu ([kolízie](/docs/voices#collisions)).

Pod každým riadkom tlačidlo **Stlmiť** daný hlas stíši a **Sólo** ho prehrá samostatne. Kliknutím na číslo riadka vyberiete daný hlas. Šípky naspodku exportujú a importujú vzory všetkých štyroch hlasov. Pozrite si [Úprava vzoru](/docs/voices#pattern-dots).

![Štyri riadky vzorov, jeden pre každý hlas, a pod každým tlačidlá Stlmiť a Sólo.](/screenshots/pattern-dots.png)

## Editor obálok {#envelope-editor}

Pod editorom kroku zobrazuje sekcia **Velocity a CC** vybraný krok ako piano roll nôt, ktoré hrajú hlasy. Jej karty obsahujú dráhu velocity pre každý hlas, za nimi obálky CC daného kroku a modulované nastavenia. Stlačením **+** pridáte CC.

Na prácu s bodmi zvoľte **Upraviť**, **Kresliť** alebo **Mazať** a voľbou **Schody** alebo **Rampy** určíte, ako sa hodnota medzi nimi mení. **Mriežka** nastavuje, kam sa nové body prichytávajú. Pozrite si [Obálky velocity a CC](/docs/envelopes).

![Editor obálok s obálkou CC 74 v tvare rampy nad notami kroku.](/screenshots/envelope-editor.png)

## Prehrávanie a tempo {#transport}

**Odposluch kroku** ostáva vypnutý, kým sa sekvencia nezastaví. **Nahrávať** pripraví nahrávanie z MIDI vstupu. Tempo nastavíte v rozsahu **20 až 400 BPM** písaním, zvislým ťahaním alebo tlačidlami mínus a plus.

Ak nič nepočujete alebo nemôžete nahrávať, prečítajte si oznámenie v ľavom dolnom rohu. Hlási chýbajúce smerovanie, chýbajúce vstupy, načítavanie syntetizátora a prehliadač bez Web MIDI.

## Úprava hodnôt {#editing-values}

Číselné ovládače podporujú písanie, tlačidlá mínus a plus aj zvislé ťahanie. Pomalé ťahanie robí malé zmeny, rýchlejšie prejde väčšiu časť rozsahu. Celé ťahanie sa vráti jedným krokom späť.

**Upraviť → Späť** a **Znova** fungujú aj pre úpravy krokov, nahrané zábery a importy MIDI.
