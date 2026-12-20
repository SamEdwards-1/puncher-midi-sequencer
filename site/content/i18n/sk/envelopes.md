---
title: Obálky velocity a CC
group: Tvarovanie prednesu
description: Tvarujte jednotlivé údery a kreslite zmeny kontrolérov v rámci kroku.
order: 9
---

## Úprava velocity nôt {#velocity}

Každý hlas má pod riadkami vzorov kartu **Dynamika**. Hlavička lízatka označuje začiatok noty a jej velocity; vodorovná stopka ukazuje jej dĺžku. Zvislým ťahaním za ktorúkoľvek z nich zmeníte velocity. Kliknutím na hlavičku ju vrátite na velocity hlasu.

V režime **Kresliť** ťahajte cez viacero nôt a namaľujete ich velocity. Noty pochádzajú zo vzorov hlasov, preto v tejto dráhe noty pridávať nemôžete. Zmeny sa uplatnia na bodku vzoru, ktorá notu vytvorila. Čiary akcentu sa riadia nastavením **Nastavenia → Všeobecné → Sila akcentu**.

![Vybraný hlas je jasný; ostatné hlasy ostávajú viditeľné za ním.](/screenshots/velocity.png)

## Kreslenie obálky CC {#cc-envelope}

Kontrolér pridáte stlačením **+** vedľa kariet dráh. Nastavte jeho **Číslo CC** a **Kanál CC**. V režime Upraviť pridáte bod kliknutím na čiaru alebo dvojklikom do prázdnej oblasti. Body presúvate ťahaním, ťahaním čiary ju zdvihnete a kliknutím na bod ho odstránite. Pravým kliknutím na bod nastavíte jeho presnú hodnotu — číslo, alebo jednu z hodnôt nastavenia, keď CC moduluje nastavenie — alebo ho odstránite tlačidlom **×**.

Na maľovanie hodnôt prepnite na **Kresliť** alebo stlačte **B**, keď je graf aktívny. Body sa prichytávajú k zvolenej mriežke. Podržaním **Alt** pracujete mimo mriežky.

Na odstraňovanie bodov prepnite na **Mazať**: ukazovateľ sa zmení na gumu a kliknutím na bod ho odstránite. Ťahaním cez viacero bodov ich odstránite všetky jedným ťahom, ktorý sa vráti ako jeden krok späť. Na schodovitej obálke má každý vodorovný schod dva úchyty: svoj bod vľavo a roh vpravo, kde skočí na ďalšiu hodnotu. Vymazaním ktoréhokoľvek z nich odstránite celý schod a na jeho mieste ostane platiť predchádzajúca hodnota. Pod gumou sa rozsvietia oba úchyty.

![Obálka CC 74 v tvare rampy nad notami, ktoré vytvorili hlasy.](/screenshots/cc-envelope.png)

## Úprava bodov z klávesnice {#keyboard}

Klávesom Tab prejdite na graf a obálku CC upravujte bez myši. Jeden bod je aktívny: je orámovaný a čítačka obrazovky ho pomenuje s jeho polohou a hodnotou, napríklad „Bod 2 na 1.1.3: 96“.

| Kláves | Akcia |
| --- | --- |
| ← / → | Predošlý alebo nasledujúci bod |
| Home / End | Prvý alebo posledný bod |
| Shift + ← / → | Presunúť bod na predošlú alebo nasledujúcu čiaru mriežky |
| ↑ / ↓ | Zvýšiť alebo znížiť hodnotu o 1, alebo na ďalšiu hodnotu nastavenia |
| Page Up / Page Down | Zvýšiť alebo znížiť hodnotu o 10, alebo o štyri hodnoty nastavenia |
| Insert alebo I | Pridať bod na čiaru na najbližšej voľnej čiare mriežky |
| Delete alebo Backspace | Odstrániť bod |
| Enter, Shift + F10 alebo kláves Ponuka | Otvoriť hodnotu bodu ako pravé kliknutie; Esc vráti do grafu |
| B | Prepnúť medzi Kresliť a Upraviť |

Rad zmien hodnoty alebo času jedného bodu sa vráti jedným krokom späť. Dráhy dynamiky zatiaľ nemajú úpravy z klávesnice.

## Schody alebo rampy {#steps-or-ramps}

**Schody** držia hodnotu až do ďalšieho bodu. **Rampy** kreslia priamy prechod medzi bodmi. Nové obálky používajú Schody, ktoré zodpovedajú aj prichádzajúcim správam MIDI kontrolérov.

Prvá hodnota sa odošle, keď sekvencér vstúpi do kroku. Zvyšok nasleduje počas kroku. Ak akcia Držať krok opakuje, obálka začne odznova pri každom opakovaní.

## Zoom a pohyb medzi krokmi {#zoom-and-navigation}

Ťahaním pravítka **nahor** priblížite, **nadol** oddialite a **do strán** posúvate. Bez ťahania použite tlačidlá oddialenia, priblíženia a zobrazenia všetkého na pravom konci pravítka a kliknutím na pravítko tam vycentrujete zobrazenie. Z klávesnice prejdite klávesom Tab na pravítko: **←** / **→** posúvajú, **Page Up** / **Page Down** posúvajú o celé zobrazenie, **Home** / **End** idú na začiatok alebo koniec kroku a **+**, **−** a **0** priblížia, oddialia a zobrazia všetko. Prepínač v rohu pravítka nad klávesmi zúži piano roll na klávesy použité v sekvencii. Klávesy, ktoré sa nezmestia, sa posúvajú v rámci rollu.

Vybraná karta CC ostane otvorená, aj keď zmeníte krok. Na kroku bez tohto CC sa zobrazí ako prázdna dráha. Kreslením do nej vytvoríte obálku pre daný krok.
