import { PACE_LABELS, PACES, PaceId } from "@midiseq/core"
import glyphs from "../../assets/fonts/pace-glyphs.json"
import "../../assets/fonts/notes.css"

// The private-use characters belong only to PUNCHER Notes. The mapping is
// explicit so adding or reordering a pace can't silently change its glyph.
const codepoints: Record<PaceId, number> = glyphs

/** A pace in notation; the label beside it is what names it. */
export const PaceIcon = ({ pace }: { pace: PaceId }) => (
  <span
    aria-hidden="true"
    className="puncher-note"
    data-glyph={String.fromCodePoint(codepoints[pace])}
  />
)

// the paces as a ComboBox lists them, each with its note
export const PACE_OPTIONS = PACES.map((pace) => ({
  value: pace,
  label: PACE_LABELS[pace],
  icon: <PaceIcon pace={pace} />,
}))
