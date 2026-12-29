---
title: Zorientujte sa
group: Začíname
description: Sekvencér určuje trasu. Mriežka drží noty. Hlasy z nich vytvoria prednes.
order: 3
---

## Okno {#the-window}

Jeden stĺpec obsahuje riadok nastavení **sekvencera**, **mriežku**, **editor kroku**, **dráhy vzorov** s kartou otvoreného hlasu a **piano roll**. Hore sú Súbor, Úpravy, nastavenia, ovládanie prehrávania a tempo.

Stĺpec sa posúva spolu. Najskôr odíde riadok nastavení; mriežka zostane hore a zmenšuje sa, rolka rastie po spodok okna.

![Hlavné oblasti PUNCHER: sekvencer, mriežka, editor, dráhy, rolka a hlasy. Obrázok možno zväčšiť.](/screenshots/midiseq.png)

## Editor kroku {#step-editor}

Pod mriežkou hlavička ukazuje číslo, stupnicu, tempo, noty, **Kopírovať, Prilepiť, Vyčistiť** a stav kroku. Šípka vľavo zbalí editor, čím uvoľní miesto dráham a rolke. Otvorený ponúka noty a [skok](/docs/jumps). Pozri [úpravu nôt](/docs/steps#notes).

## Nastavenia hlasu {#voice-settings}

**Zapnutý** je uložený prepínač na začiatku nástrojov patternu nad bodkami. Jeho ozubené koliesko pripája CC automatizáciu, ktorá sa číta pri každej bodke.

Presety sú v skupine s dĺžkou patternu, tempom, pravidlom a dynamikou. Oba panely nástrojov zostávajú na jednom riadku. Pri zúžení karty sa ovládanie postupne presúva do **⋯**: najprv úpravy bodiek, potom podmienka, pravdepodobnosť, opakovanie, dynamika, akcent a artikulácia. Obrázok používa presety Dotted eighths, Quarters legato, Habanera a Sustained na zobrazenie viazaných a držaných nôt.

[Zapnutie a Sólo](/docs/voices#enable-and-solo) · [Presets](/docs/voices#rhythm-presets) · [Patterns](/docs/voices)

![Vybraný hlas sa otvorí ako karta s nastaveniami nad číslovanými bodmi vzoru.](/screenshots/voice-tabs.png)

## Body vzoru {#pattern-dots}

Štyri dráhy pod editorom zdieľajú 16 stĺpcov. Farebný bod hrá, sivý mlčí, vyblednutý je za koncom krátkeho vzoru. Kliknutím alebo ťuknutím bod vyberiete a otvoríte jeho hlas bez zmeny rytmu. Ďalší klik alebo ťuk na vybraný bod ho zapne či vypne. Pravý klik alebo podržanie iba vyberá. Pás ukáže [dosiahnuté body](/docs/voices#pace-bands), ikony prepojenia vpravo dole pri bodoch [kolízie](/docs/voices#collisions).

Číslo hlasu alebo nástroj otvára a zatvára kartu. **Stlmiť** a **Sólo** sú dočasné ovládanie počúvania. Automatizovateľný prepínač **Zapnutý** je prvý nad bodkami; presety sú v skupine s dĺžkou, tempom patternu, pravidlom a dynamikou. Šípky **Patterny** importujú a exportujú štyri hlasy. Pozrite [Zapnutie a Sólo](/docs/voices#enable-and-solo) a [Úprava patternu](/docs/voices#pattern-dots).

![Štyri dráhy s číslom, nástrojom, stlmením a sólom na začiatku.](/screenshots/pattern-dots.png)

## Editor obálok {#envelope-editor}

Pod dráhami zobrazuje noty vybraného kroku cez celú šírku a zvyšnú výšku. Karty obsahujú dynamiku hlasov, potom CC a modulované nastavenia. **+** pridá CC.

**Upraviť / Kresliť / Guma** pracujú s bodmi, **Schody / Rampy** určia prechody. **Mriežka** určuje prichytávanie. Pozri [dynamiku a CC](/docs/envelopes).

![Rampa CC 74 nad notami kroku.](/screenshots/envelope-editor.png)

## Úzke okná {#narrow-windows}

Rozloženie zostáva. Ak v riadku sekvencera či páse hlasu chýba miesto, menej používané prvky postupne prejdú pod **⋯** namiesto zalomenia riadkov.

## Na telefóne {#phone}

Pod 768 px sú karty **Mriežka / Krok**. Hore je pri prehrávaní jedno menu pre súbor, úpravy, import a export vzorov, nastavenia a pomoc.

- Mriežka ukazuje kroky a akcie. Dlhé podržanie otvorí menu. Riadok nad ňou sumarizuje veľkosť, tempo, smer, slučku, stupnicu a transpozíciu; otvorí list **Sekvencia** so všetkými nastaveniami a nájdenými stupnicami ako štítkami.
- Krok ukáže zbalený editor, otvorený hlas v dvoch radoch po osem, ostatné malé a rolku.
- Kliknutím alebo ťuknutím bod vyberiete a otvoríte jeho hlas bez zmeny rytmu. Ďalší klik alebo ťuk na vybraný bod ho zapne či vypne. Pravý klik alebo podržanie iba vyberá. Ťah prsta maľuje ako prvý bod a nič neotvorí. V otvorenom hlase podržte a ťahajte pre [výber bodov](/docs/voices#select-dots).
- Ťuk na notu rozbliká jej bod.
- Spodná lišta pomenuje bod; **Možnosti** otvorí jeho nastavenia v liste.
- Karta sumarizuje hlas. Tlačidlo pri Zapnutý / Sólo otvorí tempo, vzor, pravidlo, dynamiku, gate, transpozíciu, prispôsobenie, kanál a nástroj.
- Prútik otvorí **Predvoľby**, pole Predvoľba ďalší list rytmov s okamžitým výberom. Dole sú euklidovské hodnoty, tempo a úpravy. Pozri [rytmické predvoľby](/docs/voices#rhythm-presets).

![Karta Krok na telefóne s otvoreným hlasom 1, dvoma riadkami bodov a pianovou rolkou pod nimi.](/screenshots/phone.png)

## Prehrávanie a tempo {#transport}

**Prehrať** začína na výbere alebo začiatku slučky, ak je výber mimo. **Skúšanie kroku** je dostupné až po zastavení. **Nahrávať** pripraví MIDI od vybraného kroku. Tempo **20–400 BPM** zadáte, potiahnete zvislo alebo upravíte ±.

Kliknutím na **4/4** vedľa tempa nastavíte takt alebo pridáte zmenu od konkrétneho taktu. Počítadlo zobrazuje takt, dobu a šestnástinu. **1.2.1** označuje začiatok druhej doby prvého taktu.

Pri problémoch čítajte správu vľavo dole; presunie sa hore, ak by zakryla ovládač, a Esc ju skryje. Hlási chýbajúce trasy, vstupy, načítanie syntetizátora a chýbajúce Web MIDI.

## Úprava hodnôt {#editing-values}

Číselné ovládače podporujú písanie, tlačidlá mínus a plus aj zvislé ťahanie. Pomalé ťahanie robí malé zmeny, rýchlejšie prejde väčšiu časť rozsahu. Celé ťahanie sa vráti jedným krokom späť.

**Upraviť → Späť** a **Znova** fungujú aj pre úpravy krokov, nahrané zábery a importy MIDI.
