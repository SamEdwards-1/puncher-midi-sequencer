import { PACES, PaceId } from "@midiseq/core"
import type { CSSProperties } from "react"
import glyphs from "../../assets/fonts/pace-glyphs.json"
import type { Format, LocalizationKey } from "../../localize/useLocalization"
import "../../assets/fonts/notes.css"

// The private-use characters belong only to PUNCHER Notes. The mapping is
// explicit so adding or reordering a pace can't silently change its glyph.
const codepoints: Record<PaceId, number> = glyphs

// Every glyph is 1 em wide, its note set to the left so the dots and the
// triplets' 3 have room to its right, and a bar's whole note on its
// label's baseline, drawn larger, with its roman numeral after it; this is
// how far its ink's middle sits from the em's, in em, as measured in the
// font. Remeasure if the font changes.
const PLAIN: readonly [number, number] = [-0.242, -0.014]
const FLAGGED: readonly [number, number] = [-0.18, -0.014]
const DOTTED: readonly [number, number] = [-0.141, -0.014]
const TRIPLET: readonly [number, number] = [-0.117, -0.045]
const INK_CENTRES: Record<PaceId, readonly [number, number]> = {
  "16bar": [0.002, -0.034],
  "14bar": [0.002, -0.034],
  "12bar": [-0.054, -0.034],
  "10bar": [-0.148, -0.034],
  "8bar": [-0.006, -0.034],
  "6bar": [-0.102, -0.034],
  "4bar": [-0.102, -0.034],
  "2bar": [-0.158, -0.034],
  "1bar": [-0.263, 0.009],
  "2ndD": DOTTED,
  "2nd": PLAIN,
  "2ndT": TRIPLET,
  "4thD": DOTTED,
  "4th": PLAIN,
  "8thD": DOTTED,
  "4thT": TRIPLET,
  "8th": FLAGGED,
  "16thD": DOTTED,
  "8thT": TRIPLET,
  "16th": FLAGGED,
  "32ndD": DOTTED,
  "16thT": TRIPLET,
  "32nd": FLAGGED,
  "32ndT": TRIPLET,
}

/**
 * A pace in notation; the label beside it is what names it. `style` sizes
 * it where 1.5rem won't do: notes.css is outside the layers, so a class
 * can't. `centred` moves its ink to the middle of its box, for a note on
 * its own, as in a dot, rather than one lined up beside a label.
 */
export const PaceIcon = ({
  pace,
  style,
  centred = false,
}: {
  pace: PaceId
  style?: CSSProperties
  centred?: boolean
}) => {
  const [x, y] = INK_CENTRES[pace]
  return (
    <span
      aria-hidden="true"
      className="puncher-note"
      data-glyph={String.fromCodePoint(codepoints[pace])}
      data-pace={pace}
      style={centred ? { ...style, translate: `${-x}em ${-y}em` } : style}
    />
  )
}

// each note value's name; a pace id is one of these, or a count of bars,
// with D after it for dotted or T for a triplet ("8thD", "16thT", "4bar")
const NOTE_NAMES = {
  "2nd": "sequencer-pace-half",
  "4th": "sequencer-pace-4th",
  "8th": "sequencer-pace-8th",
  "16th": "sequencer-pace-16th",
  "32nd": "sequencer-pace-32nd",
} as const satisfies Record<string, LocalizationKey>

/**
 * A pace in the page's language (3.1.2): in English exactly the core's
 * PACE_LABELS ("8th D", "16 Bars"), which the webmcp tools keep using.
 */
export const paceLabel = (say: Format, pace: PaceId): string => {
  const bars = /^(\d+)bar$/.exec(pace)
  if (bars !== null) {
    return say("sequencer-pace-bars", { count: Number(bars[1]) })
  }
  const [, note, kind] = /^(\d+(?:nd|th))([DT]?)$/.exec(pace) ?? []
  const name = say(NOTE_NAMES[note as keyof typeof NOTE_NAMES])
  return kind === "D"
    ? say("sequencer-pace-dotted", { note: name })
    : kind === "T"
      ? say("sequencer-pace-triplet", { note: name })
      : name
}

// the paces as a ComboBox lists them, each with its note
export const paceOptions = (say: Format) =>
  PACES.map((pace) => ({
    value: pace,
    label: paceLabel(say, pace),
    icon: <PaceIcon pace={pace} />,
  }))
