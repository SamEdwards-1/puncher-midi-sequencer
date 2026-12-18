---
title: AI agenti (WebMCP)
group: Agenti
description: Nechajte AI v prehliadači čítať a upravovať sekvenciu pred vašimi očami cez WebMCP.
order: 15
---

## Čo je WebMCP {#what-it-is}

[WebMCP](https://webmachinelearning.github.io/webmcp/) je návrh webového štandardu, ktorým stránka ponúkne AI agentovi v prehliadači **nástroje**. Každý má názov, popis a vstupy. Agent ich nájde a volá podobne ako cez [Model Context Protocol](https://modelcontextprotocol.io/), ale bežia v stránke.

Pracuje s otvoreným patchom vo vašej relácii, bez účtu, servera či nahrávania súborov. Zmeny ihneď vidíte v PUNCHER.

Ide o návrh W3C Web Machine Learning Community Group. API sa mení a žiadny prehliadač ho ešte nezapína pre každý web.

## Čo agent dokáže {#tools}

PUNCHER má devätnásť nástrojov na čítanie celej sekvencie a takmer všetky ručné úpravy.
| Nástroj | Úloha |
| --- | --- |
| `get_sequence` | Nastavenia, hlasy, vzory, neprázdne kroky, modulácie, prehrávanie a výber |
| `set_steps` | Noty, transpozícia, pomlčky, preskoky, [skoky](/docs/jumps), [CC obálky](/docs/envelopes) viacerých krokov |
| `set_voices` | Nastavenia hlasu, vzor a možnosti bodov |
| `list_rhythm_presets` | Názvy rytmov, skupiny, tempo bodov a body |
| `apply_rhythm_preset` | Použije pomenovaný rytmus ako panel |
| `set_euclidean` | Rovnomerne rozloží údery a otočí ich ako Údery, Dĺžka, Otočenie |
| `transform_pattern` | Obrátiť, invertovať, zrkadliť, zdvojiť, polovica, náhodne, vyčistiť, vyplniť |
| `list_chord_progressions` | Vypíše akordické postupy so skupinou, stupnicou, akordmi a dĺžkou |
| `import_chord_progression` | To, čo **Panel nástrojov sekvencie → Vložiť akordický postup…**: zapíše postup do krokov, ako jedno späť |
| `set_sequencer` | Tempo, veľkosť, tempo krokov, smer, slučka, stupnica a ďalšie |
| `set_modulations` | Zviaže nastavenie s CC pre [moduláciu](/docs/modulation) |
| `step_menu` | Kopírovať, prilepiť, vložiť pred/za, vyčistiť, vymazať |
| `play`, `pause`, `stop` | Prehrávanie |
| `set_recording` | Nahrávanie a cieľový krok |
| `set_actions` | [Hold, Sync, Flip, Transpose](/docs/actions) |
| `select_step` | Zobrazí, prehrá alebo zaradí krok |
| `undo`, `redo` | Späť / Znova |
| `clear_sequence` | Vyprázdni kroky a obnoví hlasy |

Čísla krokov, hlasov a bodov začínajú 1. Noty majú názvy, C4 je stredné C. Nástroje rozpoznávajú predvoľbu či euklidovský rytmus ako panel.

## Čo zostáva na vás {#limits}

Agent neuloží, neotvorí ani neexportuje súbory, pretože dialóg potrebuje váš klik. Nemení **Nastavenia** MIDI vstupov a výstupov, témy ani SoundFonty. Nahrávanie zapne, ale hrať doň môžete len vy.

Zvuk potrebuje klik či kláves na stránke; volanie agenta nestačí. Ak syntetizátor mlčí, kliknite raz do PUNCHER. `play` a `get_sequence` povedia agentovi, keď by nič nebolo počuť.

## Späť a bezpečnosť {#undo}

- **Jedna požiadavka, jedno Späť.** Úpravy → Späť (Ctrl + Z) vráti celé volanie. Bez zmeny nie je záznam.
- **Všetko alebo nič.** Chybná časť zruší celú zmenu a agent dostane dôvod.
- **Vidíte výsledok.** Prvý upravený krok či hlas sa vyberie.
- **Patch zostáva v prehliadači.** Agent vidí iba výsledky volaní, najmä `get_sequence`. Štatistika zaznamenáva iba názov nástroja. Názvy patchov a súborov môžu byť z ľubovoľného otvoreného súboru, preto ich agent musí brať ako nedôveryhodný obsah.

## Zapnutie {#turn-on}

Na [punchermidi.app](https://www.punchermidi.app/edit/) použite **Chrome 149 alebo novší**. PUNCHER je v [origin trial](https://developer.chrome.com/docs/web-platform/origin-trials), takže nič nenastavujete. Skúška trvá do marca 2027.

Lokálne či na inej adrese:
1. Otvorte `chrome://flags/#enable-webmcp-testing`.
2. Zapnite **WebMCP for testing** na Enabled a reštartujte Chrome.

Dostupnosť sa mení: [Microsoft Edge tiež ponúka skúšobnú verziu WebMCP](https://developer.microsoft.com/en-us/microsoft-edge/origin-trials/trials/0b76fe60-b266-458e-a285-04e375c0c31a). Tento postup je pre Chrome. PUNCHER sprístupní nástroje iba vtedy, keď má stránka zapnuté API WebMCP; názov prehliadača sám prístup nezaručí. Bez API sekvencer funguje normálne.

## Vyskúšanie {#try-it}

Najrýchlejšie cez rozšírenie Chrome **Model Context Tool Inspector**:
1. Nainštalujte z [Chrome Web Store](https://chromewebstore.google.com/detail/gbpdfapgefenggkahomfgkhfehlcenpd).
2. Otvorte [editor](https://www.punchermidi.app/edit/) a ikonou rozšírenia panel nástrojov so vstupmi.
3. Spustite `get_sequence` so vstupom `{}`; vráti patch.
4. Spustite `set_sequencer` s `{ "tempo": 96, "scale": "A minor" }`. Nastavenia sa ihneď zmenia, Úpravy → Späť ich vrátia.

Potom požiadajte: „Vytvor štyri akordy v a mol, basu v hlase 1 a arpeggio v hlase 2, potom prehraj.“ Dobrý agent najskôr číta, potom párkrát upraví a prehrá.

## Ak nástroje nevidno {#troubleshooting}

- Overte Google Chrome 149 alebo novší.
- Obnovte Ctrl + Shift + R.
- DevTools → Application → Frames → top → Origin Trials ukáže prijatie tokenu alebo dôvod odmietnutia.
- Mimo punchermidi.app zapnite príznak podľa [Zapnutia](/docs/webmcp#turn-on).

## Ďalšie informácie {#learn-more}

- [Špecifikácia WebMCP](https://webmachinelearning.github.io/webmcp/), návrh W3C
- [GitHub](https://github.com/webmachinelearning/webmcp), vysvetlenia, chyby, návrhy
- [Skorý náhľad](https://developer.chrome.com/blog/webmcp-epp), oznámenie Chrome, dokumentácia a ukážky
- [Origin trials](https://developer.chrome.com/docs/web-platform/origin-trials), skúšanie na weboch
- [Inspector](https://github.com/beaufortfrancois/model-context-tool-inspector), zdroj a návod
