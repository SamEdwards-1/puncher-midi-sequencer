"""Makes the served UI font from booksss, the source font.

    python app/scripts/protect-ui-font.py      (or: npm run ui-font --workspace app)

Needs Python 3 with fontTools and brotli (pip install fonttools brotli).

booksss-VF.woff2 is the source and is never served. This writes
ui-font.woff2 beside it, which scripts/uiFont.ts serves under a hashed name.
It is made harder to take and reuse, though no web font can be made
pirate-proof, as the browser has to download whatever it draws:

- subset to the characters the app's sources use, in every localisation,
  plus all of Latin, its punctuation and the symbols, for the user's own
  text (names of songs, patterns and parts can be anything). booksss has
  no Persian, Korean, Japanese or Chinese, so text in those falls through
  to the system fonts styles.css names, as it always has;
- its family, full and PostScript names replaced with a meaningless one, so
  it doesn't install as booksss, and its glyph names dropped;
- its embedding bits (fsType) set to restricted licence embedding;
- the copyright and licence notice written into its name table.

Run it again whenever booksss or the app's text gains a character.
"""

import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

FONTS = Path(__file__).resolve().parent.parent / "src" / "assets" / "fonts"
SOURCE = FONTS / "booksss-VF.woff2"
OUTPUT = FONTS / "ui-font.woff2"
SOURCES = Path(__file__).resolve().parent.parent / "src"

COPYRIGHT = "Copyright (c) Sam Edwards. All rights reserved."
LICENCE = (
    "booksss is licensed for use in Puncher (punchermidi.app) only. "
    "It may not be extracted, installed, redistributed or used elsewhere."
)
# the name a browser sees; it matches nothing on a desktop
HIDDEN_NAME = "u0"

# Latin with its extensions, spacing marks, punctuation, currency, letterlike
# symbols, arrows and maths: whatever the user may type, in any language the
# font covers
RANGES = [
    (0x0020, 0x024F),
    (0x02B0, 0x02FF),
    (0x1E00, 0x1EFF),
    (0x2000, 0x22FF),
]


def used_characters():
    """Every character in the app's sources: its text in each localisation."""
    found = set()
    for path in SOURCES.rglob("*"):
        if path.suffix in {".ts", ".tsx", ".css", ".json"}:
            found.update(ord(c) for c in path.read_text(encoding="utf-8"))
    return found


def main():
    font = TTFont(SOURCE)
    covered = set(font.getBestCmap())
    wanted = used_characters()
    for first, last in RANGES:
        wanted.update(range(first, last + 1))
    unicodes = sorted(covered & wanted)

    options = subset.Options()
    options.flavor = "woff2"
    options.layout_features = ["*"]
    options.glyph_names = False
    options.name_IDs = []  # rewritten below
    options.name_languages = ["*"]
    options.notdef_outline = True
    options.recalc_bounds = True
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=unicodes)
    subsetter.subset(font)

    # the axis and instance names (256 and up) the variable tables refer to
    # survived the subset; give it only those and the notice
    name = font["name"]
    for platform, encoding, language in ((3, 1, 0x409), (1, 0, 0)):
        for name_id, text in (
            (0, COPYRIGHT),
            (1, HIDDEN_NAME),
            (2, "Regular"),
            (3, HIDDEN_NAME),
            (4, HIDDEN_NAME),
            (6, HIDDEN_NAME),
            (13, LICENCE),
        ):
            name.setName(text, name_id, platform, encoding, language)
    name.names = [
        record
        for record in name.names
        if record.nameID in {0, 1, 2, 3, 4, 6, 13} or record.nameID >= 256
    ]

    os2 = font["OS/2"]
    os2.fsType = 0x0002  # restricted licence embedding
    font["post"].formatType = 3.0  # no glyph names

    font.flavor = "woff2"
    font.save(OUTPUT)
    print(f"{OUTPUT.name}: {len(unicodes)} characters, {OUTPUT.stat().st_size} bytes")


if __name__ == "__main__":
    sys.exit(main())
