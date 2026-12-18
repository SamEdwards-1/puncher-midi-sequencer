import { chordOfNotes, type NotesChordType, type StepJSON } from "@midiseq/core"

/**
 * The kinds of harmony a step's tile is coloured by, in the order the tile
 * swatches list them. One for each of the theme's eight jump colours, so a
 * ninth would need a ninth colour.
 */
export const CHORD_FAMILIES = [
  "major",
  "minor",
  "dominant",
  "suspended",
  "diminished",
  "augmented",
  "single",
  "other",
] as const
export type ChordFamily = (typeof CHORD_FAMILIES)[number]

/** Which of the theme's `--midiseq-jump-N` colours each family is drawn in. */
export const FAMILY_COLOR: Record<ChordFamily, number> = {
  major: 0, // yellow
  minor: 7, // blue
  dominant: 4, // orange
  suspended: 6, // green
  diminished: 5, // purple
  augmented: 2, // pink
  single: 1, // cyan
  other: 3, // lime
}

const FAMILY_OF: Record<NotesChordType, ChordFamily> = {
  major: "major",
  maj7: "major",
  add9: "major",
  maj9: "major",
  "6": "major",
  minor: "minor",
  m7: "minor",
  "m(add9)": "minor",
  m9: "minor",
  m11: "minor",
  m13: "minor",
  m6: "minor",
  "7": "dominant",
  "9": "dominant",
  "11": "dominant",
  "13": "dominant",
  "7b9": "dominant",
  "7#9": "dominant",
  sus2: "suspended",
  sus4: "suspended",
  diminished: "diminished",
  m7b5: "diminished",
  dim7: "diminished",
  augmented: "augmented",
}

/**
 * The family of the chord a step's notes make. It comes from the notes alone,
 * never the patch's scale, so a change of key recolours nothing. "other" is
 * notes that make no chord in the table, and a step with no notes at all.
 */
export const chordFamily = ({
  notes,
}: Pick<StepJSON, "notes">): ChordFamily => {
  const chord = chordOfNotes(notes)
  if (chord === null) return "other"
  if (chord.type !== null) return FAMILY_OF[chord.type]
  return chord.pitches.length === 1 ? "single" : "other"
}
