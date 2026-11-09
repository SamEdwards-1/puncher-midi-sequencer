// A chord named from the notes that sound it, as the step editor's chord
// diagram names a step (#521). Its own table, apart from the progressions'
// `chordName` (#497, which names a chord from its degree in a key): the two
// spell suffixes alike ("m7b5", "dim"), so they can be reconciled into one
// table when the chord progression stack merges. Names are ASCII and spell
// notes with sharps, as `noteNumberToName` does.

import { noteNumberToName } from "./noteName"

/** The chords named from notes, each as its suffix after the root. */
export type NotesChordType =
  | "major"
  | "minor"
  | "diminished"
  | "augmented"
  | "sus2"
  | "sus4"
  | "6"
  | "m6"
  | "7"
  | "maj7"
  | "m7"
  | "m7b5"
  | "dim7"

// Each chord's semitones above its root, ascending, and its suffix. The order
// breaks ties where neither candidate root is the lowest note (C6/E against
// Am7/E): the commoner chord first.
const CHORDS: { type: NotesChordType; steps: number[]; suffix: string }[] = [
  { type: "major", steps: [0, 4, 7], suffix: "" },
  { type: "minor", steps: [0, 3, 7], suffix: "m" },
  { type: "7", steps: [0, 4, 7, 10], suffix: "7" },
  { type: "maj7", steps: [0, 4, 7, 11], suffix: "maj7" },
  { type: "m7", steps: [0, 3, 7, 10], suffix: "m7" },
  { type: "diminished", steps: [0, 3, 6], suffix: "dim" },
  { type: "augmented", steps: [0, 4, 8], suffix: "aug" },
  { type: "sus4", steps: [0, 5, 7], suffix: "sus4" },
  { type: "sus2", steps: [0, 2, 7], suffix: "sus2" },
  { type: "6", steps: [0, 4, 7, 9], suffix: "6" },
  { type: "m6", steps: [0, 3, 7, 9], suffix: "m6" },
  { type: "m7b5", steps: [0, 3, 6, 10], suffix: "m7b5" },
  { type: "dim7", steps: [0, 3, 6, 9], suffix: "dim7" },
]

const pitchClass = (note: number) => ((note % 12) + 12) % 12

/** A pitch class's name with no octave: 0 is "C", 6 is "F#". */
export const pitchClassName = (pitch: number) =>
  noteNumberToName(60 + pitchClass(pitch)).replace(/-?\d+$/, "")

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

  // every reading of the notes the table has: a root and its chord
  const readings = pitches.flatMap((root) => {
    const steps = pitches
      .map((pitch) => pitchClass(pitch - root))
      .sort((a, b) => a - b)
      .join(",")
    const index = CHORDS.findIndex((chord) => chord.steps.join(",") === steps)
    return index === -1 ? [] : [{ root, index }]
  })
  // a root on the bass beats any other; then the table's order does
  const best = readings.sort(
    (a, b) =>
      Number(b.root === bass) - Number(a.root === bass) || a.index - b.index,
  )[0]
  if (best !== undefined) {
    const { root, index } = best
    return {
      pitches: upFrom(pitches, root),
      root,
      bass,
      type: CHORDS[index].type,
      name:
        pitchClassName(root) +
        CHORDS[index].suffix +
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
