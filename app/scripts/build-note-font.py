"""Build PUNCHER Notes from original vector outlines, with a specimen.

Run from any directory: python app/scripts/build-note-font.py
Build-only dependencies: pip install -r app/scripts/note-font-requirements.txt
The app uses the checked-in WOFF2; Python is not needed for npm build.
"""

import base64
import json
import re
from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.svgLib.path import parse_path
from fontTools.ttLib import TTFont

APP = Path(__file__).resolve().parents[1]
ASSETS = APP / "src/assets/fonts"
MAPPING = json.loads((ASSETS / "pace-glyphs.json").read_text())

# Coordinates are SVG-style (y grows down), on a 1000-unit em. Each
# glyph has the same advance, so changing the pace never shifts the label.
HEAD = "M 355 682 C 355 727 293 777 226 777 C 181 777 159 758 159 728 C 159 681 226 632 291 632 C 332 632 355 651 355 682 Z"
HOLE = "M 206 735 C 220 754 316 698 309 675 C 296 652 192 710 206 735 Z"
WHOLE = "M 460 660 C 460 723 378 762 285 762 C 190 762 110 723 110 660 C 110 597 190 558 285 558 C 378 558 460 597 460 660 Z M 214 604 C 181 638 267 751 326 715 C 367 678 268 561 214 604 Z"
STEM = "M 323 210 H 355 V 691 H 323 Z"
# A curved flag returning to the stem; repeated at 125-unit intervals.
FLAG = "M 323 210 C 354 256 432 274 462 327 C 500 393 472 464 426 509 C 455 450 462 399 427 365 C 402 340 351 327 323 310 Z"
DOT = "M 557 680 A 35 35 0 1 1 487 680 A 35 35 0 1 1 557 680 Z"

# Small, custom outline numerals, drawn on a 100 x 160 grid. These are
# part of each duration's glyph, not characters borrowed from another font.
DIGITS = {
    "1": "M 16 31 L 49 0 H 75 V 160 H 47 V 35 L 16 61 Z",
    "2": "M 4 40 C 4 -15 100 -15 100 39 C 100 70 68 91 32 133 H 100 V 160 H 0 V 136 C 25 101 71 64 71 42 C 71 18 32 19 31 43 Z",
    "3": "M 3 9 C 54 -14 100 3 100 42 C 100 60 92 74 78 81 C 97 91 103 104 103 121 C 103 162 48 177 0 151 L 10 127 C 43 145 73 142 73 121 C 73 103 59 94 30 94 V 69 C 56 69 71 61 71 44 C 71 24 48 22 12 34 Z",
    "4": "M 54 0 H 85 V 99 H 105 V 124 H 85 V 160 H 57 V 124 H 0 V 99 Z M 57 43 L 24 99 H 57 Z",
    "6": "M 90 3 L 82 28 C 44 15 28 42 28 66 C 64 44 101 64 101 109 C 101 179 0 181 0 109 C 0 28 29 -14 90 3 Z M 29 109 C 29 145 73 145 73 109 C 73 77 29 77 29 109 Z",
    "8": "M 50 -2 C 104 -2 114 58 83 78 C 119 100 108 162 50 162 C -8 162 -19 100 17 78 C -14 58 -4 -2 50 -2 Z M 50 24 C 20 24 20 65 50 65 C 80 65 80 24 50 24 Z M 50 92 C 17 92 17 136 50 136 C 83 136 83 92 50 92 Z",
}


def outlines(pace):
    """Return (SVG path, affine transform) pairs for a complete pace."""
    identity = (1, 0, 0, 1, 0, 0)
    if pace.endswith("bar"):
        yield WHOLE, identity
        count = pace[:-3]
        if count != "1":
            # Whole note times N, avoiding a multi-measure REST symbol.
            yield "M 514 590 L 535 569 L 580 614 L 625 569 L 646 590 L 601 635 L 646 680 L 625 701 L 580 656 L 535 701 L 514 680 L 559 635 Z", identity
            for i, digit in enumerate(count):
                yield DIGITS[digit], (1, 0, 0, 1, 677 + 118 * i, 557)
        return
    yield HEAD, identity
    if pace.startswith("2nd"):
        yield HOLE, identity
    yield STEM, identity
    flags = next((n for prefix, n in [("8th", 1), ("16th", 2), ("32nd", 3)] if pace.startswith(prefix)), 0)
    for i in range(flags):
        yield FLAG, (1, 0, 0, 1, 0, i * 125)
    if pace.endswith("D"):
        yield DOT, identity
    if pace.endswith("T"):
        yield DIGITS["3"], (1.1, 0, 0, 1.1, 483, 163)


def build():
    core = (APP.parent / "packages/core/src/entities/paces.ts").read_text()
    pace_block = core.split("export const PACE_BEATS = {", 1)[1].split("} as const", 1)[0]
    assert set(re.findall(r'"([^"]+)":', pace_block)) == set(MAPPING), "Update pace-glyphs.json for the current pace options"
    assert len(set(MAPPING.values())) == len(MAPPING)
    names = {pace: f"pace.{pace}" for pace in MAPPING}
    glyphs = {".notdef": TTGlyphPen(None).glyph(), "space": TTGlyphPen(None).glyph()}
    for pace, name in names.items():
        pen = TTGlyphPen(None)
        # SVG -> font coordinates, preserving holes with opposite winding.
        curve_pen = Cu2QuPen(TransformPen(pen, (1, 0, 0, -1, 0, 850)), 0.8, reverse_direction=True)
        for path, transform in outlines(pace):
            parse_path(path, TransformPen(curve_pen, transform))
        glyphs[name] = pen.glyph()

    font = FontBuilder(1000, isTTF=True)
    font.setupGlyphOrder(list(glyphs))
    font.setupCharacterMap({32: "space", **{code: names[pace] for pace, code in MAPPING.items()}})
    font.setupGlyf(glyphs)
    font.setupHorizontalMetrics({name: (1000, getattr(glyph, "xMin", 0)) for name, glyph in glyphs.items()})
    font.setupHorizontalHeader(ascent=850, descent=-150)
    font.setupNameTable({
        "familyName": "PUNCHER Notes", "styleName": "Regular",
        "uniqueFontIdentifier": "PUNCHER Notes Regular 1.0",
        "fullName": "PUNCHER Notes Regular", "psName": "PUNCHERNotes-Regular",
        "version": "Version 1.0", "description": "Original pace notation for PUNCHER MIDI Sequencer",
    })
    font.setupOS2(sTypoAscender=850, sTypoDescender=-150, sTypoLineGap=0,
                 usWinAscent=850, usWinDescent=150, fsType=0, fsSelection=0xC0, version=4)
    font.setupPost()
    font.setupMaxp()
    # Stable bytes across rebuilds, including the OpenType timestamps.
    font.font.recalcTimestamp = False
    font.font["head"].created = font.font["head"].modified = 3873830400
    font.font.flavor = "woff2"
    target = ASSETS / "puncher-notes.woff2"
    font.save(target)

    # Decode the actual compressed output and check coverage and clipping.
    decoded = TTFont(target)
    assert decoded.getBestCmap() == font.font.getBestCmap()
    for name in names.values():
        glyph = decoded["glyf"][name]
        assert glyph.numberOfContours > 0
        assert 0 <= glyph.xMin < glyph.xMax <= 1000
        assert -150 <= glyph.yMin < glyph.yMax <= 850

    encoded = base64.b64encode(target.read_bytes()).decode()
    cards = "\n".join(
        f'<article><span class="note" aria-hidden="true">&#{code};</span><strong>{pace}</strong><code>U+{code:04X}</code><div class="sizes"><span style="font-size:24px">&#{code};</span><span style="font-size:32px">&#{code};</span></div></article>'
        for pace, code in MAPPING.items()
    )
    (ASSETS / "specimen.html").write_text(f'''<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>PUNCHER Notes — all 20 paces</title>
<style>
@font-face{{font-family:Notes;src:url(data:font/woff2;base64,{encoded}) format("woff2")}}
*{{box-sizing:border-box}}body{{margin:0;padding:40px;background:#1c212e;color:#cbd5eb;font:15px system-ui}}
h1{{margin:0;font-size:32px}}p{{color:#97a7c8;max-width:760px;line-height:1.6}}main{{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;max-width:1100px}}
a{{color:inherit}}
article{{display:flex;flex-direction:column;align-items:center;background:#303b50;border-radius:8px;padding:14px}}
.note{{font:80px/1 Notes;color:#fff}}code{{font-size:11px;color:#97a7c8;margin:6px}}.sizes{{font-family:Notes;display:flex;gap:20px;align-items:center;height:36px}}
@media(prefers-color-scheme:light){{body{{background:#f4f6fb;color:#253453}}article{{background:#fff}}.note{{color:#253453}}}}
</style><h1>PUNCHER Notes · Smooth edition</h1><p>Used in both app pace inputs. <a href="specimen-pixel.html">View the pixel edition</a></p><p>20 original duration glyphs, one for every pace. Dotted notes carry an augmentation dot; triplets carry a 3. Bar lengths use a whole note × the bar count (4/4). Each card also shows the font at 24 and 32 px.</p><main>{cards}</main></html>
''', encoding="utf-8")
    print(f"Built and verified {len(MAPPING)} pace glyphs: {target.stat().st_size} bytes")


if __name__ == "__main__":
    build()
