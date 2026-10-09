# PUNCHER Notes

Two original WOFF2 fonts cover the same 20 pace options. Both use the
private-use range U+E000–U+E013 in `pace-glyphs.json`.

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

## Notation

- 1 Bar: whole note (four quarter-note beats, matching the engine).
- 2, 4, 8 and 16 Bars: whole note × the bar count, not multi-measure rests.
- Half, quarter, eighth, sixteenth and thirty-second: ordinary note shapes.
- D: augmentation dot, 1.5 times the ordinary duration.
- T: numeral 3, two-thirds of the ordinary duration; one triplet unit.

These are app icon fonts, not general text or SMuFL engraving fonts. No
third-party font outlines are included.

## Use

`PaceIcon` imports `notes.css` and selects the character from the shared
mapping. `PACE_OPTIONS` pairs each glyph with its text label. The default
`.puncher-note` class uses the smooth family at 1.5rem (normally 24px).
Icons are decorative and hidden from assistive technology. Text search,
keyboard selection, copied labels and saved pace IDs keep their text values.

To explicitly use the pixel edition elsewhere, combine the classes:

```html
<span class="puncher-note puncher-note--pixel" data-glyph="&#xE00F;" aria-hidden="true"></span>
```

Pixel glyphs use a 32 × 32 grid, 5 × 7 triplet numerals, 4 × 4 dots and
2-pixel stems. Their bitmaps become square TrueType outlines for browser
compatibility. The optional class uses 32 CSS px with a 28px line box.
Prefer 32px multiples; fractional positioning or browser zoom can still
introduce antialiasing.

Vite bundles both local WOFF2 assets through the stylesheet, including the
production `/edit/` base. No CDN or operating-system music font is needed.
Each specimen embeds its font so it also works directly from disk, and
links to the other edition.

## Rebuild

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
