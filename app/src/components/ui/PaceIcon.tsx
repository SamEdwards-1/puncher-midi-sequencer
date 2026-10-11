import { PACE_LABELS, PACES, PaceId } from "@midiseq/core"
import type { CSSProperties } from "react"
import glyphs from "../../assets/fonts/pace-glyphs.json"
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
  "16bar": [0.006, -0.011],
  "14bar": [0.006, -0.011],
  "12bar": [-0.066, -0.011],
  "10bar": [-0.161, -0.011],
  "8bar": [-0.018, -0.011],
  "6bar": [-0.113, -0.011],
  "4bar": [-0.113, -0.011],
  "2bar": [-0.185, -0.011],
  "1bar": [-0.282, 0.026],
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

// the paces as a ComboBox lists them, each with its note
export const PACE_OPTIONS = PACES.map((pace) => ({
  value: pace,
  label: PACE_LABELS[pace],
  icon: <PaceIcon pace={pace} />,
}))
