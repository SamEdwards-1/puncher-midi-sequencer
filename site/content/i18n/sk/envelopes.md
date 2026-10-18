---
title: Obálky velocity a CC
group: Tvarovanie prednesu
description: Tvarujte jednotlivé údery a kreslite zmeny kontrolérov v rámci kroku.
order: 9
---

## Úprava dynamiky {#velocity}

Každý hlas má kartu **Dynamika** pod dráhami vzorov. Hlava značky určuje začiatok a dynamiku, vodorovná stopka dĺžku. Obe možno ťahať zvislo; klik na hlavu obnoví dynamiku hlasu.

V režime **Kresliť** maľujete cez viac nôt. Noty pochádzajú zo vzorov, tu ich nepridáte. Zmena patrí bodu, ktorý notu vytvoril. Čiary akcentu používa **Nastavenia → Všeobecné → Sila akcentu**.

Stlmený hlas si ponechá kartu Dynamika. Prerušované obrysy vo všetkých dráhach dynamiky a CC ukazujú noty, ktoré by hral po zapnutí; ide o náhľad bez zvuku. Dynamiku môžete pripraviť pred zrušením stlmenia. Pomlčka ani krok bez nôt nemajú čo zobraziť.

![Vybraný hlas je jasný, ostatné vidno za ním.](/screenshots/velocity.png)

## Kreslenie obálky CC {#cc-envelope}

Kontrolér pridáte stlačením **+** vedľa kariet dráh. Nastavte jeho **Číslo CC** a **Kanál CC**. V režime Upraviť pridáte bod kliknutím na čiaru alebo dvojklikom do prázdnej oblasti. Body presúvate ťahaním, ťahaním čiary ju zdvihnete a kliknutím na bod ho odstránite. Pravým kliknutím na bod nastavíte jeho presnú hodnotu — číslo, alebo jednu z hodnôt nastavenia, keď CC moduluje nastavenie — alebo ho odstránite tlačidlom **×**.

Na maľovanie hodnôt prepnite na **Kresliť** alebo stlačte **B**, keď je graf aktívny. Body sa prichytávajú k zvolenej mriežke. Podržaním **Alt** pracujete mimo mriežky.

Na odstraňovanie bodov prepnite na **Mazať**: ukazovateľ sa zmení na gumu a kliknutím na bod ho odstránite. Ťahaním cez viacero bodov ich odstránite všetky jedným ťahom, ktorý sa vráti ako jeden krok späť. Na schodovitej obálke má každý vodorovný schod dva úchyty: svoj bod vľavo a roh vpravo, kde skočí na ďalšiu hodnotu. Vymazaním ktoréhokoľvek z nich odstránite celý schod a na jeho mieste ostane platiť predchádzajúca hodnota. Pod gumou sa rozsvietia oba úchyty.

![Obálka CC 74 v tvare rampy nad notami, ktoré vytvorili hlasy.](/screenshots/cc-envelope.png)

## Kopírovanie, vyčistenie a odstránenie obálky {#copy-clear-remove}

V dráhe CC otvorte ponuku **Hodnoty CC** (**⋮**) a skopírujte hodnoty. Vyberte iný krok alebo CC a vložte ich. Nahradia sa body a tvar Kroky/Rampy, číslo CC a kanál cieľa zostanú. V prázdnej dráhe sa vytvorí obálka. Napríklad krivku jasu z kroku 1 vložíte do kroku 2 bez kopírovania nôt.

Vyčistenie hodnôt z tohto kroku odstráni body, ale ponechá dráhu CC. **Vymazať všetko** odstráni obálku CC z kroku. Ak bola poslednou obálkou ovládajúcou nastavenie v patchi, odstráni sa aj jej modulácia. Odpojenie cez koliesko nastavenia namiesto toho ponechá obálky ako obyčajné CC.

## Úprava bodov klávesnicou {#keyboard}

Tabom zamerajte CC graf. Aktívny bod má kruh a čítačka oznámi pozíciu a hodnotu, napríklad „Bod 2 na 1.1.3: 96“.

| Kláves | Akcia |
| --- | --- |
| ← / → | Predošlý / ďalší bod |
| Home / End | Prvý / posledný |
| Shift + ← / → | Posun na predošlú / ďalšiu čiaru mriežky |
| ↑ / ↓ | Hodnota o 1 alebo ďalšia hodnota nastavenia |
| Page Up / Down | Hodnota o 10 alebo štyri hodnoty nastavenia |
| Insert alebo I | Nový bod na čiare pri ďalšej voľnej čiare mriežky |
| Delete / Backspace | Vymazať |
| Enter, Shift + F10 alebo Menu | Otvoriť hodnotu ako pravým klikom; Esc späť do grafu |
| B | Kresliť / Upraviť |

Séria zmien času alebo hodnoty jedného bodu sa vráti naraz. Dráhy dynamiky ešte nemajú úpravu klávesnicou.

## Schody alebo rampy {#steps-or-ramps}

**Schody** držia hodnotu až do ďalšieho bodu. **Rampy** kreslia priamy prechod medzi bodmi. Nové obálky používajú Schody, ktoré zodpovedajú aj prichádzajúcim správam MIDI kontrolérov.

Prvá hodnota sa odošle, keď sekvencér vstúpi do kroku. Zvyšok nasleduje počas kroku. Ak akcia Držať krok opakuje, obálka začne odznova pri každom opakovaní.

## Priblíženie a pohyb {#zoom-and-navigation}

Ťahajte pravítko **hore** na priblíženie, **dole** na oddialenie a **nabok** na posun. Vpravo sú aj tlačidlá oddialiť, priblížiť a prispôsobiť; klik vycentruje pohľad. Tab na pravítko: **← / →** posúva, **Page Up / Down** o celý pohľad, **Home / End** na začiatok / koniec kroku, **+ / − / 0** približuje, odďaľuje a prispôsobuje. Prepínač nad klávesmi obmedzí klaviatúru na použité klávesy; tie, čo sa nezmestia, sa posúvajú v rolke.

Vybraná karta CC zostáva otvorená aj pri prechode na krok, ktorý túto obálku nemá. Keď má modulované CC obálku na niektorom kroku, jeho karta sa zobrazí na všetkých krokoch. Tlmená karta znamená, že tu obálka chýba. Kreslenie alebo vloženie ju vytvorí; dovtedy sa používa uložená hodnota nastavenia.
