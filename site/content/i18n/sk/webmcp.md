---
title: Agenti AI (WebMCP)
group: Agenti
description: Nechajte agenta AI vo vašom prehliadači čítať a upravovať sekvenciu, kým sa pozeráte, cez WebMCP.
order: 15
---

## Čo je WebMCP {#what-it-is}

[WebMCP](https://webmachinelearning.github.io/webmcp/) je navrhovaný webový štandard, ktorý umožňuje stránke ponúknuť **nástroje** agentovi AI bežiacemu v prehliadači. Každý nástroj má názov, popis a popis vstupu, ktorý prijíma. Agent nájde nástroje stránky a volá ich podobne, ako by volal nástroje cez [Model Context Protocol](https://modelcontextprotocol.io/), len tieto nástroje bežia priamo v stránke.

Agent teda pracuje s tým, čo vidíte: s vaším otvoreným patchom, vo vašej vlastnej relácii, bez účtu, servera či nahrávania. Všetko, čo zmení, sa v aplikácii PUNCHER objaví hneď, ako sa to stane.

WebMCP je návrh komunitnej skupiny W3C pre strojové učenie na webe (Web Machine Learning Community Group). API sa stále mení a zatiaľ ho žiadny prehliadač nezapína pre všetky stránky.

## Čo agent dokáže {#tools}

PUNCHER ponúka devätnásť nástrojov. S nimi môže agent prečítať celú sekvenciu a zmeniť takmer všetko, čo môžete zmeniť ručne.

| Nástroj | Robí |
| --- | --- |
| `get_sequence` | Číta všetko: nastavenia, hlasy a vzory, každý krok, v ktorom niečo je, modulácie, prehrávanie a výber |
| `set_steps` | Noty, transpozícia, pomlčky a preskočenia, [skoky](/docs/jumps) a [obálky CC](/docs/envelopes) na ľubovoľnom počte krokov |
| `set_voices` | Nastavenia hlasu, jeho vzor a možnosti jeho bodiek |
| `list_rhythm_presets` | Vypíše pomenované rytmy z panela **Predvoľby** hlasu, každý so skupinou, rýchlosťou a bodkami |
| `apply_rhythm_preset` | Nastaví hlasu pomenovaný rytmus, ako keď ho zvolíte v paneli **Predvoľby** |
| `set_euclidean` | Rozloží počet úderov čo najrovnomernejšie cez vzor a potom ho otočí, ako **Údery**, **Dĺžka** a **Otočenie** v paneli |
| `transform_pattern` | To, čo robí lišta **Úpravy** v paneli: obrátiť, invertovať, zrkadliť, zdvojiť, polovica, náhodne, vymazať alebo vyplniť |
| `set_sequencer` | Tempo, veľkosť, rýchlosť, smer, slučka, stupnica a ostatné nastavenia sekvencéra |
| `set_modulations` | Viaže nastavenie na CC, ako jeho ozubené koliesko, takže obálky krokov ho [modulujú](/docs/modulation) |
| `step_menu` | To, čo ponúka pravé kliknutie na krok: kopírovať, prilepiť, vložiť pred alebo za, vyprázdniť, odstrániť |
| `play`, `pause`, `stop` | Prehrávanie |
| `set_recording` | Tlačidlo **Nahrávať** a krok, do ktorého sa nahráva |
| `set_actions` | [Držať, Sync, Otočiť a Transponovať](/docs/actions) |
| `select_step` | To, čo robí kliknutie na krok: zobrazí ho, prehrá ho, alebo ho zaradí ako nasledujúci |
| `undo`, `redo` | **Upraviť → Späť** a **Znova** |
| `clear_sequence` | Vyprázdni kroky a obnoví hlasy |

Kroky, hlasy a bodky sú číslované od 1, tak ako ich ukazuje PUNCHER. Noty majú názvy, pričom C4 je stredné C. Keď sú bodky hlasu predvoľba alebo euklidovský rytmus, nástroje to uvedú vedľa nich, tak ako panel **Predvoľby**.

## Čo ostáva vaše {#limits}

Agent nemôže ukladať, otvárať ani exportovať súbory, pretože tie vyžadujú vaše kliknutie v dialógu súborov. Nemôže meniť **Nastavenia**: MIDI výstupy a vstupy, motívy a SoundFonty. Môže spustiť nahrávanie, ale hrať do neho môžete iba vy.

Prehliadače tiež spustia zvuk až po vašom kliknutí alebo stlačení klávesu na stránke a volanie agenta sa nepočíta. Ak je vstavaný syntetizátor ticho, raz kliknite kdekoľvek v aplikácii PUNCHER. `play` a `get_sequence` agentovi povedia, keď by nebolo nič počuť.

## Vrátenie späť a bezpečnosť {#undo}

- **Každá požiadavka je jeden krok späť.** Nech jedno volanie zmení čokoľvek, **Upraviť → Späť** (Ctrl + Z) to vezme späť naraz. Volanie, ktoré nič nezmení, nezanechá záznam.
- **Všetko alebo nič.** Ak sa niektorá časť požiadavky nedá urobiť, nezmení sa nič a agent sa dozvie, čo opraviť.
- **Vidíte, ako sa to deje.** Prvý krok alebo hlas, ktorý agent upraví, sa vyberie, takže zmena je na očiach.
- **Patch ostáva vo vašom prehliadači.** Nástroje pôsobia na patch otvorený v stránke. Agent vidí iba to, čo jeho volania vrátia, najmä cez `get_sequence`, a štatistiky používania aplikácie PUNCHER zaznamenávajú iba to, ktorý nástroj sa volal. Názvy patchov a súborov môžu pochádzať z ľubovoľného súboru, ktorý ste otvorili, preto sa agentovi hovorí, aby s nimi zaobchádzal ako s nedôveryhodným obsahom.

## Zapnutie {#turn-on}

Na [punchermidi.app](https://www.punchermidi.app/edit/) použite **Chrome 149 alebo novší**. PUNCHER sa zúčastňuje na [skúšobnej verzii pôvodu](https://developer.chrome.com/docs/web-platform/origin-trials) (origin trial) WebMCP v Chrome, ktorá zapne API pre túto stránku bez akéhokoľvek nastavovania z vašej strany. Skúšobná verzia trvá do marca 2027.

Spustenie aplikácie PUNCHER na vlastnom počítači alebo na inej adrese vyžaduje namiesto toho testovací príznak Chrome:

1. Otvorte `chrome://flags/#enable-webmcp-testing`.
2. Nastavte **WebMCP for testing** na **Enabled** a znova spustite Chrome.

Iné prehliadače a iné aplikácie založené na Chromiu zatiaľ WebMCP neponúkajú. V nich PUNCHER nenaponúka žiadne nástroje a nič iné sa nezmení.

## Vyskúšajte to {#try-it}

Najrýchlejší spôsob, ako nástroje vidieť, je rozšírenie Chrome **Model Context Tool Inspector**:

1. Nainštalujte ho z [Internetového obchodu Chrome](https://chromewebstore.google.com/detail/gbpdfapgefenggkahomfgkhfehlcenpd).
2. Otvorte [editor](https://www.punchermidi.app/edit/) a potom kliknutím na ikonu rozšírenia otvorte jeho bočný panel. Uvádza nástroje aplikácie PUNCHER so vstupom, ktorý každý prijíma.
3. Zvoľte `get_sequence`, zadajte `{}` a spustite ho. Vráti sa aktuálny patch.
4. Zvoľte `set_sequencer` a spustite `{ "tempo": 96, "scale": "A minor" }`. Nastavenia sekvencéra nad mriežkou ho hneď nasledujú a **Upraviť → Späť** to vráti.

Potom požiadajte agenta o niečo hudobné, napríklad *„Vytvor štvorakordovú slučku v a mol s basou v hlase 1 a arpeggiom v hlase 2 a potom ju prehraj.“* Dobrý agent najprv prečíta sekvenciu, potom urobí niekoľko volaní a výsledok prehrá.

## Ak sa nezobrazia žiadne nástroje {#troubleshooting}

- Skontrolujte, že ste v Google Chrome 149 alebo novšom, nie v inom prehliadači.
- Načítajte editor znova stlačením **Ctrl + Shift + R**.
- V DevTools otvorte **Application → Frames → top**. V časti **Origin Trials** Chrome ukazuje, či prijal token aplikácie PUNCHER pre WebMCP, a ak nie, prečo.
- Mimo punchermidi.app, vrátane vášho vlastného počítača, zapnite príznak opísaný v časti [Zapnutie](/docs/webmcp#turn-on).

## Ďalšie informácie {#learn-more}

- [Špecifikácia WebMCP](https://webmachinelearning.github.io/webmcp/), návrh komunitnej skupiny W3C pre strojové učenie na webe
- [WebMCP na GitHube](https://github.com/webmachinelearning/webmcp) s vysvetlením, hláseniami a návrhmi
- [Skorý náhľad WebMCP](https://developer.chrome.com/blog/webmcp-epp), oznámenie Chrome a registrácia k jeho dokumentácii a ukážkam
- [Skúšobné verzie pôvodu](https://developer.chrome.com/docs/web-platform/origin-trials), ako Chrome vyskúša nové funkcie na skutočných stránkach
- [Model Context Tool Inspector](https://github.com/beaufortfrancois/model-context-tool-inspector), zdrojový kód rozšírenia a návod
- [Model Context Protocol](https://modelcontextprotocol.io/), protokol, podľa ktorého je WebMCP modelovaný
