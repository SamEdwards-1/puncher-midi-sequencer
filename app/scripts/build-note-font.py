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

# Roman numerals for the bar counts, on a 200-unit cap height: plain
# thick strokes with clear gaps, so II, IV and VIII count at a glance.
ROMAN = {
    "I": ("M 0 0 H 36 V 200 H 0 Z", 36),
    "V": ("M 0 0 H 38 L 65 136 L 92 0 H 130 L 85 200 H 45 Z", 130),
    "X": ("M 0 0 H 40 L 65 64 L 90 0 H 130 L 86 100 L 130 200 H 90 L 65 136 L 40 200 H 0 L 44 100 Z", 130),
}
ROMAN_GAP = 26
ROMAN_SCALE = 1.35
# How far the bars' whole note (and its numeral) sits below where it was
# drawn: raised so its foot is on the label's baseline beside it. A pace
# icon is centred on its label's line, which puts that baseline 0.208 em
# above the font's, at 15.4 of the icon's 24 px.
WHOLE_DROP = -120
# The bars' glyphs are drawn larger than the other notes, grown from the
# whole note's foot and moved left so XIV, the widest, still fits the em.
BAR_SCALE = 1.13
BAR_LEFT = 20


def roman(count):
    """Spell a bar count, 2 to 16, in roman numerals."""
    out = ""
    for value, letters in [(10, "X"), (9, "IX"), (5, "V"), (4, "IV"), (1, "I")]:
        while count >= value:
            out += letters
            count -= value
    return out


# A small, custom outline triplet numeral, drawn on a 100 x 160 grid. It is
# part of each triplet's glyph, not a character borrowed from another font.
DIGITS = {
    "3": "M 3 9 C 54 -14 100 3 100 42 C 100 60 92 74 78 81 C 97 91 103 104 103 121 C 103 162 48 177 0 151 L 10 127 C 43 145 73 142 73 121 C 73 103 59 94 30 94 V 69 C 56 69 71 61 71 44 C 71 24 48 22 12 34 Z",
}


def outlines(pace):
    """Return (SVG path, affine transform) pairs for a complete pace."""
    identity = (1, 0, 0, 1, 0, 0)
    if pace.endswith("bar"):
        foot = 762 + WHOLE_DROP

        def grown(a, b, c, d, e, f):
            # (a..f) then the bar scale about the whole note's left foot
            return (a * BAR_SCALE, b * BAR_SCALE, c * BAR_SCALE, d * BAR_SCALE,
                    BAR_LEFT + (e - 110) * BAR_SCALE, foot + (f - foot) * BAR_SCALE)

        yield WHOLE, grown(1, 0, 0, 1, 0, WHOLE_DROP)
        count = int(pace[:-3])
        if count != 1:
            # The whole note then the bar count, standing on its foot; not
            # a multi-measure REST symbol.
            x = 500
            for letter in roman(count):
                path, width = ROMAN[letter]
                yield path, grown(ROMAN_SCALE, 0, 0, ROMAN_SCALE, x, foot - 200 * ROMAN_SCALE)
                x += (width + ROMAN_GAP) * ROMAN_SCALE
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
<title>PUNCHER Notes — all {len(MAPPING)} paces</title>
<style>
@font-face{{font-family:Notes;src:url(data:font/woff2;base64,{encoded}) format("woff2")}}
*{{box-sizing:border-box}}body{{margin:0;padding:40px;background:#1c212e;color:#cbd5eb;font:15px system-ui}}
h1{{margin:0;font-size:32px}}p{{color:#97a7c8;max-width:760px;line-height:1.6}}main{{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;max-width:1100px}}
a{{color:inherit}}
article{{display:flex;flex-direction:column;align-items:center;background:#303b50;border-radius:8px;padding:14px}}
.note{{font:80px/1 Notes;color:#fff}}code{{font-size:11px;color:#97a7c8;margin:6px}}.sizes{{font-family:Notes;display:flex;gap:20px;align-items:center;height:36px}}
@media(prefers-color-scheme:light){{body{{background:#f4f6fb;color:#253453}}article{{background:#fff}}.note{{color:#253453}}}}
</style><h1>PUNCHER Notes · Smooth edition</h1><p>Used in both app pace inputs. <a href="specimen-pixel.html">View the pixel edition</a></p><p>{len(MAPPING)} original duration glyphs, one for every pace. Dotted notes carry an augmentation dot; triplets carry a 3. Bar lengths use a whole note and the bar count in roman numerals (4/4). Each card also shows the font at 24 and 32 px.</p><main>{cards}</main></html>
''', encoding="utf-8")
    print(f"Built and verified {len(MAPPING)} pace glyphs: {target.stat().st_size} bytes")


if __name__ == "__main__":
    build()
