import { chordDefinitions } from "./chordDefinitions"
import { pitchClass, pitchClassName } from "./noteName"

const chords = Object.values(chordDefinitions)
export type NotesChordType = (typeof chords)[number]["type"]

/** What a set of notes is, as the chord diagram shows it. */
export interface NotesChord {
  /** Every pitch class sounding, from `root` (or the lowest note) upward. */
  pitches: number[]
  /** The chord's root, or the one note; null when the notes make no chord. */
  root: number | null
  /** The lowest note's pitch class. */
  bass: number
  /** The chord from the table, or null for one note or no chord. */
  type: NotesChordType | null
  /**
   * The name to show: "Am", "G7", "C/E" with a bass that isn't the root, the
   * one note's name, or the note names ("C D F#") when no chord fits.
   */
  name: string
}

// the pitch classes from `from` upward, round the octave
const upFrom = (pitches: number[], from: number) =>
  [...pitches].sort((a, b) => pitchClass(a - from) - pitchClass(b - from))

// A bass-rooted match always wins. Otherwise try shapes in table order.
const matchChord = (pitches: number[], bass: number) => {
  const candidates = chords.filter(
    (chord) => chord.intervals.length === pitches.length,
  )
  const fits = (root: number, intervals: readonly number[]) =>
    intervals.every((interval) => pitches.includes(pitchClass(root + interval)))
  const bassChord = candidates.find((chord) => fits(bass, chord.intervals))
  if (bassChord) return { root: bass, chord: bassChord }
  for (const chord of candidates) {
    const root = pitches.find((pitch) => fits(pitch, chord.intervals))
    if (root !== undefined) return { root, chord }
  }
}

/**
 * The chord `notes` make, as MIDI note numbers in any order and octave;
 * null with no notes. Octaves fold into one. Where the notes fit more than
 * one chord in the table (C E G A is C6 and Am7), the one rooted on the
 * lowest note wins, then the one first in the table.
 */
export const chordOfNotes = (notes: readonly number[]): NotesChord | null => {
  if (notes.length === 0) {
    return null
  }
  const bass = pitchClass(Math.min(...notes))
  const pitches = [...new Set(notes.map(pitchClass))]
  if (pitches.length === 1) {
    return {
      pitches,
      root: bass,
      bass,
      type: null,
      name: pitchClassName(bass),
    }
  }

  const best = matchChord(pitches, bass)
  if (best !== undefined) {
    const { root, chord } = best
    return {
      pitches: upFrom(pitches, root),
      root,
      bass,
      type: chord.type,
      name:
        pitchClassName(root) +
        chord.suffix +
        (root === bass ? "" : `/${pitchClassName(bass)}`),
    }
  }

  const ordered = upFrom(pitches, bass)
  return {
    pitches: ordered,
    root: null,
    bass,
    type: null,
    name: ordered.map(pitchClassName).join(" "),
  }
}
