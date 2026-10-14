# App fonts

The app's fonts: Geist Sans, the UI's text face, and the PUNCHER Notes
icon fonts for the pace glyphs. The mono font (`--midiseq-mono-font`) is a
system stack, and the docs site (`site/`) sets its own.

| Font family | Asset | Use |
| --- | --- | --- |
| Geist Sans | `geist/dist/fonts/geist-sans/Geist-Variable.woff2` | All UI text, through `--midiseq-font` |
| PUNCHER Notes | `puncher-notes.woff2` | Pace glyphs |
| PUNCHER Notes Pixel | `puncher-notes-pixel.woff2` | Optional pixel pace glyphs |

## Geist Sans

The UI uses the official `geist` package's variable WOFF2, self-hosted by
`scripts/uiFont.ts` under its content hash. The same plugin preloads the
font and injects its `@font-face` rule in the app, theme studio and Storybook.
`src/uiFontReady.ts` waits for "Geist Sans" before the first render, for
three seconds at most. There is no runtime font CDN request.

The normal face covers weights 100–900. Kerning, standard ligatures,
contextual alternates and tabular numbers are enabled through
`--midiseq-font-features`; the mono stack retains its own features.
Japanese and Chinese retain the system fallbacks in `styles.css`.

Geist is by Vercel and Basement Studio, distributed under the
[SIL Open Font License](https://github.com/vercel/geist-font/blob/main/LICENSE).
Its licence ships at `public/fonts/Geist-LICENSE.txt` as well as in the
installed package.

## booksss (legacy assets)

booksss is retained for the outlined PUNCHER logo and its rebuild script.
The following describes its legacy embedding pipeline; the UI now serves
Geist Sans instead of `ui-font.woff2`.

A variable font from the font-generator project: one CFF2 outline set
with a `wght` axis from 100 to 900 (400 by default) and nine named
instances, Thin, ExtraLight, Light, Regular, Medium, SemiBold, Bold,
ExtraBold and Black. Every weight the UI asks for is drawn from the axis,
never synthesized. It covers Latin text, digits, punctuation, arrows and
the symbols the UI shows; Japanese and Chinese fall through
`--midiseq-font` to the system fonts listed for them in `styles.css`.

### Embedding

`booksss-VF.woff2` is the source and is never served. What is served is
`ui-font.woff2`, made from it by `scripts/protect-ui-font.py`
(`pnpm --dir app ui-font`, which needs Python 3 with
`pip install fonttools brotli`). The script subsets it to the characters
the app's sources use plus all of Latin, for whatever the user types,
replaces its names with a meaningless one so it won't install as booksss,
drops its glyph names, sets its embedding bits (fsType) to restricted and
writes the copyright and licence notice into it. Run it again when booksss
changes or the app's text gains a character it doesn't have. booksss has
no Persian, Korean, Japanese or Chinese; those fall through to the system
fonts either way.

`scripts/uiFont.ts` serves `ui-font.woff2` under a name that is only its
hash (`assets/<hash>.woff2`), and puts a preload first in the page's head
and this rule after it, so the font is fetched alongside the page. The app
holds its first render until `document.fonts.load()` has it
(`src/uiFontReady.ts`), for three seconds at most, so no text is drawn in
the fallback first:

```html
<link rel="preload" href="/edit/assets/<hash>.woff2" as="font" type="font/woff2" crossorigin="anonymous">
<style data-ui-font>
@font-face {
  font-family: "booksss";
  src: url(/edit/assets/<hash>.woff2) format("woff2");
  font-weight: 100 900;
  font-style: normal;
  font-display: block;
}
</style>
```

The Vite plugin does it for `index.html` in development and in the build
(and for the theme studio's page), and `.storybook/main.ts` does the same
in Storybook's preview. On Netlify, `netlify.toml` limits the editor's
assets to its own origin (CORS and `Cross-Origin-Resource-Policy`), and
`netlify/edge-functions/ui-font.ts` serves the font only to a font load
from one of its own pages (`Sec-Fetch-Dest: font` and a same-origin
`Sec-Fetch-Site`, or Origin or Referer as a fallback), with
`Cache-Control: private`: opening its URL in a tab, from devtools or with
curl gets a 403. None of this makes it pirate-proof: once drawn, the font
is in the browser's memory and cache, and a script that fakes the headers
can still fetch it. It stops casual downloads, easy reuse and hotlinking. The tests run in jsdom, which draws no text, so they check
the plugin rather than the face (`uiFont.test.ts`).

### Features

The font has `kern` in GPOS, and `case`, `lnum`, `tnum`, `zero`, `ss01`,
`dnom` and `ordn` in GSUB, all single substitutions.

The former `--midiseq-font-features` turned on `kern`, `case`, `lnum`, `tnum`, `zero`
and `ss01`. The UI font's roots (`body`, `.midiseq-theme`) set
`font-feature-settings` from it, so every element inherits them. A rule
that sets its font with the `font` shorthand resets the features to
`normal`, and has to set them again; the tooltip does.

`dnom` turns every digit into a denominator, and `ordn` every lowercase
letter into a superscript ordinal, so neither can be on everywhere. The
`font-dnom` and `font-ordn` utilities add one to a run of text, keeping the
rest:

```html
1<span class="font-ordn">st</span>
```

Features inherit into monospaced text too, and the system mono fonts have
some under the same tags (Consolas has its own `case` and `ss01`). The
`font-mono` utility, and the mono font as an SVG `font-family` attribute,
set `font-feature-settings: normal`, so the mono font looks as it did.

## PUNCHER Notes

Two original WOFF2 fonts cover the same 24 pace options. Both use the
private-use range U+E000–U+E017 in `pace-glyphs.json`.

| Edition | Font family | Asset | Specimen |
| --- | --- | --- | --- |
| Smooth (app default) | PUNCHER Notes | `puncher-notes.woff2` | `specimen.html` |
| Pixel | PUNCHER Notes Pixel | `puncher-notes-pixel.woff2` | `specimen-pixel.html` |

The **smooth edition is used in both the sequencer and voice pace inputs**,
including their option menus, and for the note a pattern dot shows while a
note it played is pointed at in the piano roll, sized to the dot through
`PaceIcon`'s `style` and centred in it with `centred`. Every glyph is 1 em
wide, its note set to the left; `centred` moves its ink to the middle by the
offsets `PaceIcon.tsx` keeps for each, which need measuring again if the
glyphs change. The pixel edition is retained as a separate font with its own
family name, editable source and specimen.

### Notation

- 1 Bar: whole note (four quarter-note beats, matching the engine).
- 2 to 16 Bars, every even count: whole note then the bar count in roman
  numerals (II, IV, VI, VIII, X, XII, XIV, XVI), not multi-measure rests.
- The bar glyphs are drawn larger than the other notes: 1.3 times in the
  smooth edition, and a 13 × 9 whole note with 9-pixel numerals in the pixel
  edition.
- The bars' whole note stands on its label's baseline, where an icon
  centred on its label's line puts it: 0.208 em above the smooth font's
  baseline, 8 pixels above the pixel font's.
- Half, quarter, eighth, sixteenth and thirty-second: ordinary note shapes.
- D: augmentation dot, 1.5 times the ordinary duration.
- T: numeral 3, two-thirds of the ordinary duration; one triplet unit.

These are app icon fonts, not general text or SMuFL engraving fonts. No
third-party font outlines are included.

### Use

`PaceIcon` imports `notes.css` and selects the character from the shared
mapping. `PACE_OPTIONS` pairs each glyph with its text label. The default
`.puncher-note` class uses the smooth family at 1.5rem (normally 24px).
Icons are decorative and hidden from assistive technology. Text search,
keyboard selection, copied labels and saved pace IDs keep their text values.

To explicitly use the pixel edition elsewhere, combine the classes:

```html
<span class="puncher-note puncher-note--pixel" data-glyph="&#xE00F;" aria-hidden="true"></span>
```

Pixel glyphs use a 32 × 32 grid, 5 × 7 triplet numerals and roman numerals, 4 × 4 dots and
2-pixel stems. Their bitmaps become square TrueType outlines for browser
compatibility. The optional class uses 32 CSS px with a 28px line box.
Prefer 32px multiples; fractional positioning or browser zoom can still
introduce antialiasing.

Vite bundles both local WOFF2 assets through the stylesheet, including the
production `/edit/` base. No CDN or operating-system music font is needed.
Each specimen embeds its font so it also works directly from disk, and
links to the other edition.

### Rebuild

From the repository root, using Python 3:

```sh
python -m pip install -r app/scripts/note-font-requirements.txt
python app/scripts/build-note-font.py
python app/scripts/build-note-font-pixel.py
```

The first script contains the smooth edition's original SVG outlines and
writes `puncher-notes.woff2` plus `specimen.html`. The second contains the
pixel edition's editable `#` bitmap masks and writes
`puncher-notes-pixel.woff2` plus `specimen-pixel.html`. Rebuilding either
edition preserves the other.

Both scripts decode their WOFF2 output and check coverage, visible outlines
and bounds. The pixel build also verifies alignment to the grid. Font
metadata timestamps are fixed for repeatable builds. Dependencies are
build-only and pinned; normal app builds use the committed fonts without
Python.

FontTools' [WOFF2 support](https://fonttools.readthedocs.io/en/latest/ttLib/woff2.html)
provides the encoder and decoder.
