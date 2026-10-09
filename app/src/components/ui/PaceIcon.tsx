import { PACE_LABELS, PACES, PaceId } from "@midiseq/core"
import type { CSSProperties } from "react"
import glyphs from "../../assets/fonts/pace-glyphs.json"
import "../../assets/fonts/notes.css"

// The private-use characters belong only to PUNCHER Notes. The mapping is
// explicit so adding or reordering a pace can't silently change its glyph.
const codepoints: Record<PaceId, number> = glyphs

/**
 * A pace in notation; the label beside it is what names it. `style` sizes
 * it where 1.5rem won't do: notes.css is outside the layers, so a class
 * can't.
 */
export const PaceIcon = ({
  pace,
  style,
}: {
  pace: PaceId
  style?: CSSProperties
}) => (
  <span
    aria-hidden="true"
    className="puncher-note"
    data-glyph={String.fromCodePoint(codepoints[pace])}
    data-pace={pace}
    style={style}
  />
)

// the paces as a ComboBox lists them, each with its note
export const PACE_OPTIONS = PACES.map((pace) => ({
  value: pace,
  label: PACE_LABELS[pace],
  icon: <PaceIcon pace={pace} />,
}))
