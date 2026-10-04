---
title: Obálky velocity a CC
group: Tvarovanie prednesu
description: Tvarujte jednotlivé údery a kreslite zmeny kontrolérov v rámci kroku.
order: 9
---

## Úprava velocity nôt {#velocity}

Každý hlas má pod editorom kroku kartu **Velocity**. Hlavička lízatka označuje začiatok noty a jej velocity; vodorovná stopka ukazuje jej dĺžku. Zvislým ťahaním za ktorúkoľvek z nich zmeníte velocity. Kliknutím na hlavičku ju vrátite na velocity hlasu.

V režime **Kresliť** ťahajte cez viacero nôt a namaľujete ich velocity. Noty pochádzajú zo vzorov hlasov, preto v tejto dráhe noty pridávať nemôžete. Zmeny sa uplatnia na bodku vzoru, ktorá notu vytvorila. Čiary akcentu sa riadia nastavením **Nastavenia → Všeobecné → Sila akcentu**.

![Vybraný hlas je jasný; ostatné hlasy ostávajú viditeľné za ním.](/screenshots/velocity.png)

## Kreslenie obálky CC {#cc-envelope}

Kontrolér pridáte stlačením **+** vedľa kariet dráh. Nastavte jeho **Číslo CC** a **Kanál CC**. V režime Upraviť pridáte bod kliknutím na čiaru alebo dvojklikom do prázdnej oblasti. Body presúvate ťahaním, ťahaním čiary ju zdvihnete a kliknutím na bod ho odstránite. Pravým kliknutím na bod nastavíte jeho presnú hodnotu — číslo, alebo jednu z hodnôt nastavenia, keď CC moduluje nastavenie — alebo ho odstránite tlačidlom **×**.

Na maľovanie hodnôt prepnite na **Kresliť** alebo stlačte **B**, keď je graf aktívny. Body sa prichytávajú k zvolenej mriežke. Podržaním **Alt** pracujete mimo mriežky.

Na odstraňovanie bodov prepnite na **Mazať**: ukazovateľ sa zmení na gumu a kliknutím na bod ho odstránite. Ťahaním cez viacero bodov ich odstránite všetky jedným ťahom, ktorý sa vráti ako jeden krok späť. Na schodovitej obálke má každý vodorovný schod dva úchyty: svoj bod vľavo a roh vpravo, kde skočí na ďalšiu hodnotu. Vymazaním ktoréhokoľvek z nich odstránite celý schod a na jeho mieste ostane platiť predchádzajúca hodnota. Pod gumou sa rozsvietia oba úchyty.

![Obálka CC 74 v tvare rampy nad notami, ktoré vytvorili hlasy.](/screenshots/cc-envelope.png)

## Schody alebo rampy {#steps-or-ramps}

**Schody** držia hodnotu až do ďalšieho bodu. **Rampy** kreslia priamy prechod medzi bodmi. Nové obálky používajú Schody, ktoré zodpovedajú aj prichádzajúcim správam MIDI kontrolérov.

Prvá hodnota sa odošle, keď sekvencér vstúpi do kroku. Zvyšok nasleduje počas kroku. Ak akcia Držať krok opakuje, obálka začne odznova pri každom opakovaní.

## Zoom a pohyb medzi krokmi {#zoom-and-navigation}

Ťahaním pravítka **nahor** priblížite, **nadol** oddialite a **do strán** posúvate. Prepínač klaviatúry zúži piano roll na klávesy použité v sekvencii.

Vybraná karta CC ostane otvorená, aj keď zmeníte krok. Na kroku bez tohto CC sa zobrazí ako prázdna dráha. Kreslením do nej vytvoríte obálku pre daný krok.
