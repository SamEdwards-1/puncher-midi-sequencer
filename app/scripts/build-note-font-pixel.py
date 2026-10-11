"""Build PUNCHER Notes from original 32 x 32 bitmaps, with a specimen.

Run from any directory: python app/scripts/build-note-font-pixel.py
Build-only dependencies: pip install -r app/scripts/note-font-requirements.txt
The app uses the checked-in WOFF2; Python is not needed for the build.
"""

import base64
import json
import re
from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

APP = Path(__file__).resolve().parents[1]
ASSETS = APP / "src/assets/fonts"
MAPPING = json.loads((ASSETS / "pace-glyphs.json").read_text())

# One # is one pixel at 32 CSS px. These masks are the editable bitmap
# source, compiled to square outlines for portable WOFF2 browser support.
# A 1024-unit em makes each source pixel exactly 32 font units.
GRID = 32
PIXEL = 32
EM = GRID * PIXEL
ASCENT = 28 * PIXEL
DESCENT = -4 * PIXEL
HEAD = ["....#####", "..#######", "#########", "#######..", "#####...."]
HALF = ["....#####", "..###..##", "###....##", "##....###", "##..###..", "#####...."]
# The bars' whole note and numerals are drawn larger than the other notes.
WHOLE = ["...#######...", ".####...####.", "###.......###", "##.........##", "##.........##", "##.........##", "###.......###", ".####...####.", "...#######..."]
FLAG = ["##.....", "####...", "..####.", "....###", ".....##", ".....##", "....##.", "...##..", "..##..."]
# Roman numerals for the bar counts, as tall as the whole note, a pixel
# apart; the I is two pixels wide, like the stems.
ROMAN = {
    "I": ["##"] * 9,
    "V": ["##.##", "##.##", "##.##", "##.##", "##.##", "##.##", ".###.", ".###.", "..#.."],
    "X": ["##.##", "##.##", ".###.", ".###.", "..#..", ".###.", ".###.", "##.##", "##.##"],
}
# How many pixels the bars' whole note (and its numeral) sits below where
# it was drawn: raised so its foot is on the label's baseline beside it,
# which a 28px icon centred on its label's line puts 17.4px down it.
WHOLE_DROP = -8

# A deliberately large 5 x 7 numeral; the triplet mark has its own clear
# column, separated from the flags. Dots occupy a solid 4 x 4 block.
DIGITS = {
    "3": ["####.", "...##", "...##", ".###.", "...##", "...##", "####."],
}


def roman(count):
    """Spell a bar count, 2 to 16, in roman numerals."""
    out = ""
    for value, letters in [(10, "X"), (9, "IX"), (5, "V"), (4, "IV"), (1, "I")]:
        while count >= value:
            out += letters
            count -= value
    return out


def bitmap(pace):
    """Compose a complete glyph as a set of lit pixels, merging overlaps."""
    pixels = set()

    def stamp(mask, x, y):
        for row, line in enumerate(mask):
            for col, cell in enumerate(line):
                if cell == "#":
                    pixels.add((x + col, y + row))

    if pace.endswith("bar"):
        stamp(WHOLE, 0, 18 + WHOLE_DROP)
        count = int(pace[:-3])
        if count != 1:
            # The whole note then the bar count, not a multi-measure REST.
            x = 15
            for letter in roman(count):
                stamp(ROMAN[letter], x, 18 + WHOLE_DROP)
                x += len(ROMAN[letter][0]) + 1
    else:
        stamp(HALF if pace.startswith("2nd") else HEAD, 3, 22)
        stamp(["##"] * 21, 10, 3)
        flags = next((n for prefix, n in [("8th", 1), ("16th", 2), ("32nd", 3)] if pace.startswith(prefix)), 0)
        for i in range(flags):
            stamp(FLAG, 12, 4 + i * 6)
        if pace.endswith("D"):
            stamp(["####"] * 4, 22, 23)
        if pace.endswith("T"):
            stamp(DIGITS["3"], 22, 3)
    assert all(0 <= x < GRID and 0 <= y < GRID for x, y in pixels)
    return pixels


def draw_bitmap(pixels, pen):
    """Emit horizontal pixel runs; no curves or overlapping filled areas."""
    for y in range(GRID):
        x = 0
        while x < GRID:
            if (x, y) not in pixels:
                x += 1
                continue
            start = x
            while (x, y) in pixels:
                x += 1
            left, right = start * PIXEL, x * PIXEL
            top, bottom = ASCENT - y * PIXEL, ASCENT - (y + 1) * PIXEL
            pen.moveTo((left, top))
            pen.lineTo((right, top))
            pen.lineTo((right, bottom))
            pen.lineTo((left, bottom))
            pen.closePath()


def build():
    core = (APP.parent / "packages/core/src/entities/paces.ts").read_text()
    pace_block = core.split("export const PACE_BEATS = {", 1)[1].split("} as const", 1)[0]
    assert set(re.findall(r'"([^"]+)":', pace_block)) == set(MAPPING), "Update pace-glyphs.json for the current pace options"
    assert len(set(MAPPING.values())) == len(MAPPING)
    names = {pace: f"pace.{pace}" for pace in MAPPING}
    glyphs = {".notdef": TTGlyphPen(None).glyph(), "space": TTGlyphPen(None).glyph()}
    for pace, name in names.items():
        pen = TTGlyphPen(None)
        draw_bitmap(bitmap(pace), pen)
        glyphs[name] = pen.glyph()

    font = FontBuilder(EM, isTTF=True)
    font.setupGlyphOrder(list(glyphs))
    font.setupCharacterMap({32: "space", **{code: names[pace] for pace, code in MAPPING.items()}})
    font.setupGlyf(glyphs)
    font.setupHorizontalMetrics({name: (EM, getattr(glyph, "xMin", 0)) for name, glyph in glyphs.items()})
    font.setupHorizontalHeader(ascent=ASCENT, descent=DESCENT)
    font.setupNameTable({
        "familyName": "PUNCHER Notes Pixel", "styleName": "Regular",
        "uniqueFontIdentifier": "PUNCHER Notes Pixel Regular 2.0",
        "fullName": "PUNCHER Notes Pixel Regular", "psName": "PUNCHERNotesPixel-Regular",
        "version": "Version 2.0", "description": "32-pixel bitmap notation for PUNCHER MIDI Sequencer",
    })
    font.setupOS2(sTypoAscender=ASCENT, sTypoDescender=DESCENT, sTypoLineGap=0,
                 usWinAscent=ASCENT, usWinDescent=-DESCENT, fsType=0, fsSelection=0xC0, version=4)
    font.setupPost()
    font.setupMaxp()
    # Stable bytes across rebuilds, including the OpenType timestamps.
    font.font.recalcTimestamp = False
    font.font["head"].created = font.font["head"].modified = 3873830400
    font.font.flavor = "woff2"
    target = ASSETS / "puncher-notes-pixel.woff2"
    font.save(target)

    # Decode the actual compressed output and check coverage and clipping.
    decoded = TTFont(target)
    assert decoded.getBestCmap() == font.font.getBestCmap()
    for name in names.values():
        glyph = decoded["glyf"][name]
        assert glyph.numberOfContours > 0
        assert 0 <= glyph.xMin < glyph.xMax <= EM
        assert DESCENT <= glyph.yMin < glyph.yMax <= ASCENT
        assert all(x % PIXEL == 0 and y % PIXEL == 0 for x, y in glyph.coordinates)

    encoded = base64.b64encode(target.read_bytes()).decode()
    cards = "\n".join(
        f'<article><span class="note" aria-hidden="true">&#{code};</span><strong>{pace}</strong><code>U+{code:04X}</code><div class="sizes" aria-hidden="true"><span style="font-size:32px">&#{code};</span><span style="font-size:64px">&#{code};</span></div></article>'
        for pace, code in MAPPING.items()
    )
    (ASSETS / "specimen-pixel.html").write_text(f'''<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>PUNCHER Notes Pixel — all {len(MAPPING)} paces</title>
<style>
@font-face{{font-family:Notes;src:url(data:font/woff2;base64,{encoded}) format("woff2")}}
*{{box-sizing:border-box}}body{{margin:0;padding:40px;background:#1c212e;color:#cbd5eb;font:15px system-ui}}
h1{{margin:0;font-size:32px}}p{{color:#97a7c8;max-width:760px;line-height:1.6}}main{{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;max-width:1100px}}
a{{color:inherit}}
article{{display:flex;flex-direction:column;align-items:center;background:#303b50;border-radius:8px;padding:14px}}
.note{{font:96px/1 Notes;color:#fff}}code{{font-size:11px;color:#97a7c8;margin:6px}}.sizes{{font-family:Notes;display:flex;gap:20px;align-items:center;height:64px}}
@media(prefers-color-scheme:light){{body{{background:#f4f6fb;color:#253453}}article{{background:#fff}}.note{{color:#253453}}}}
</style><h1>PUNCHER Notes · Pixel edition</h1><p><a href="specimen.html">View the smooth edition used in the app</a></p><p>{len(MAPPING)} glyphs drawn on a 32 × 32 bitmap grid. Triplets have a distinct 5 × 7 numeral; dots are solid 4 × 4 blocks. Bar lengths use a whole note and the bar count in roman numerals (4/4). Each card shows 96 px, then the native 32 px app size and 64 px.</p><main>{cards}</main></html>
''', encoding="utf-8")
    print(f"Built and verified {len(MAPPING)} pace glyphs: {target.stat().st_size} bytes")


if __name__ == "__main__":
    build()
