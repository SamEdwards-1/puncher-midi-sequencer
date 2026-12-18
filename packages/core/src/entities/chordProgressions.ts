import { chordDefinitions } from "./chordDefinitions"
import { pitchClass, pitchClassName } from "./noteName"

/**
 * The chord progressions a sequence can be given in one move (#478), the
 * notation they are written in, and how a chord becomes a name and notes. All
 * pure, so the app, WebMCP and the docs share one source.
 *
 * Every `id` is stable and language-neutral: translations, tests and WebMCP
 * callers key on it, so renaming one breaks them. `name` is the English name.
 *
 * Semitones are counted from the major scale whatever the progression's mode:
 * `bVI` is 8 above the key note in major and in minor alike. A numeral then
 * means one thing, and can write bVII in major or V in minor, which degrees of
 * the patch's scale could not. So a chord's notes come from the key alone, and
 * `scale` only says which scale holds them (a voice bends a note outside the
 * patch's scale, see `voicedNote`). `null` means no scale in SEQUENCER_SCALES
 * holds them at the key note.
 */

export type ChordProgressionGroup = "pop" | "minor" | "jazz" | "blues" | "modal"

export const CHORD_PROGRESSION_GROUPS: ChordProgressionGroup[] = [
  "pop",
  "minor",
  "jazz",
  "blues",
  "modal",
]

export interface ChordProgression {
  id: string
  name: string
  group: ChordProgressionGroup
  // a SEQUENCER_SCALES name, or null if none holds it
  scale: string | null
  // chords separated by spaces, see `parseChord`; each takes one step, so a
  // chord that lasts longer is written twice
  chords: string
}

const row = (
  group: ChordProgressionGroup,
  id: string,
  name: string,
  chords: string,
  scale: string | null,
): ChordProgression => ({ id, name, group, scale, chords })

export const CHORD_PROGRESSIONS: ChordProgression[] = [
  row("pop", "pop-axis", "Pop axis", "I V vi IV", "major"),
  row("pop", "axis-from-six", "Axis from vi", "vi IV I V", "major"),
  row("pop", "fifties", "Fifties", "I vi IV V", "major"),
  row("pop", "three-chord-rock", "Three-chord rock", "I IV V IV", "major"),
  row("pop", "country", "Country", "I IV I V", "major"),
  row("pop", "royal-road", "Royal road", "IVmaj7 V7 iii7 vi7", "major"),
  row("pop", "stepwise-climb", "Stepwise climb", "I ii iii IV", "major"),
  row("pop", "falling-eight", "Falling eight", "I V vi iii IV I IV V", "major"),
  row("pop", "rock-cadence", "Rock cadence", "I bVI bVII I", null),
  row("pop", "mixolydian-rock", "Mixolydian rock", "I bVII IV I", "mixolydian"),
  row("minor", "minor-axis", "Minor axis", "i bVI bIII bVII", "minor"),
  row("minor", "aeolian-climb", "Aeolian climb", "i bVII bVI bVII", "minor"),
  row("minor", "andalusian", "Andalusian cadence", "i bVII bVI V", null),
  row("minor", "natural-minor", "Natural minor", "i iv v i", "minor"),
  row(
    "minor",
    "harmonic-cadence",
    "Harmonic minor cadence",
    "i iv V i",
    "harmonicMinor",
  ),
  row("minor", "minor-lift", "Minor lift", "i bVI bVII i", "minor"),
  row("minor", "minor-wander", "Minor wander", "i bIII bVII iv", "minor"),
  row("minor", "minor-drift", "Minor drift", "i v bVI bIII", "minor"),
  row(
    "minor",
    "minor-fifths",
    "Falling fifths in minor",
    "i iv bVII bIII bVI iio V i",
    null,
  ),
  row("jazz", "two-five-one", "Two-five-one", "ii7 V7 Imaj7 Imaj7", "major"),
  row(
    "jazz",
    "minor-two-five-one",
    "Minor two-five-one",
    "iim7b5 V7 i7 i7",
    null,
  ),
  row("jazz", "turnaround", "Turnaround", "Imaj7 vi7 ii7 V7", "major"),
  row("jazz", "long-turnaround", "Long turnaround", "iii7 vi7 ii7 V7", "major"),
  row(
    "jazz",
    "circle-of-fifths",
    "Circle of fifths",
    "Imaj7 IVmaj7 viim7b5 iii7 vi7 ii7 V7 Imaj7",
    "major",
  ),
  row(
    "jazz",
    "tritone-sub",
    "Tritone substitute",
    "ii7 bII7 Imaj7 Imaj7",
    null,
  ),
  row("jazz", "soul-descent", "Soul descent", "IVmaj7 iii7 ii7 Imaj7", "major"),
  row(
    "blues",
    "twelve-bar",
    "12-bar blues",
    "I7 I7 I7 I7 IV7 IV7 I7 I7 V7 IV7 I7 V7",
    null,
  ),
  row(
    "blues",
    "quick-change",
    "Quick-change blues",
    "I7 IV7 I7 I7 IV7 IV7 I7 I7 V7 IV7 I7 V7",
    null,
  ),
  row("blues", "eight-bar", "8-bar blues", "I7 V7 IV7 IV7 I7 V7 I7 V7", null),
  row(
    "blues",
    "minor-blues",
    "Minor blues",
    "i7 i7 i7 i7 iv7 iv7 i7 i7 bVI7 V7 i7 V7",
    null,
  ),
  row("modal", "dorian-vamp", "Dorian vamp", "i7 IV7", "dorian"),
  row("modal", "phrygian-vamp", "Phrygian vamp", "i bII", "phrygian"),
  row("modal", "lydian-vamp", "Lydian vamp", "I II", "lydian"),
  row("modal", "mixolydian-vamp", "Mixolydian vamp", "I bVII", "mixolydian"),
  row("modal", "minor-vamp", "Minor vamp", "i bVI", "minor"),
  row("modal", "suspended", "Suspended vamp", "Isus4 I", "major"),
]

export const chordProgression = (id: string): ChordProgression | undefined =>
  CHORD_PROGRESSIONS.find((each) => each.id === id)

export type ChordQuality = keyof typeof chordDefinitions

// The first character sets numeral case. The suffix specifies the quality.
export const CHORD_QUALITY_NOTATION = {
  major: "I",
  minor: "i",
  diminished: "io",
  augmented: "I+",
  sus2: "Isus2",
  sus4: "Isus4",
  major6: "I6",
  minor6: "i6",
  dominant7: "I7",
  major7: "Imaj7",
  minor7: "i7",
  halfDiminished7: "im7b5",
  dim7: "io7",
  add9: "Iadd9",
  minorAdd9: "iadd9",
  dominant9: "I9",
  minor9: "i9",
  major9: "Imaj9",
  dominant11: "I11",
  minor11: "i11",
  dominant13: "I13",
  minor13: "i13",
  flat9: "I7b9",
  sharp9: "I7#9",
} satisfies Record<ChordQuality, string>

const qualityByNotation = new Map(
  (Object.keys(CHORD_QUALITY_NOTATION) as ChordQuality[]).map((quality) => [
    CHORD_QUALITY_NOTATION[quality],
    quality,
  ]),
)

export interface Chord {
  // semitones above the key note, 0 to 11
  root: number
  // semitones above the root, lowest first
  intervals: number[]
  quality: ChordQuality
  // the numeral's place, 0 to 6: which letter the chord is spelled with
  degree: number
}

// the major scale, which every numeral counts from (see the top of this file)
const DEGREE_SEMITONES = [0, 2, 4, 5, 7, 9, 11]
const NUMERALS = ["i", "ii", "iii", "iv", "v", "vi", "vii"]

// an optional b or #, a numeral all in one case, and an optional type
const CHORD_NOTATION = /^(b|#)?(VII|VI|IV|V|III|II|I|vii|vi|iv|v|iii|ii|i)(.*)$/

const notation = (text: string) => {
  const match = CHORD_NOTATION.exec(text)
  if (!match) throw new Error(`Not a chord: ${text}`)
  const [, accidental, numeral, type] = match
  const quality = qualityOf(type, numeral === numeral.toUpperCase())
  if (!quality) {
    throw new Error(`Not a chord: ${text}`)
  }
  return { accidental, numeral, type, quality }
}

const qualityOf = (suffix: string, upper: boolean) => {
  // These explicit suffixes historically accepted either numeral case.
  if (suffix === "maj7") return "major7"
  if (suffix === "o") return "diminished"
  if (suffix === "m7b5") return "halfDiminished7"
  if (suffix === "sus4") return "sus4"
  return qualityByNotation.get((upper ? "I" : "i") + suffix)
}

/**
 * A chord from its notation, such as `bVII`, `ii7` or `viim7b5`. Upper case is
 * major and lower case minor. Throws on anything else: the text comes from
 * the table, so a bad one is a bug there.
 */
export const parseChord = (text: string): Chord => {
  const { accidental, numeral, quality } = notation(text)
  const lower = numeral.toLowerCase()
  const degree = NUMERALS.indexOf(lower)
  const shift = accidental === "b" ? -1 : accidental === "#" ? 1 : 0
  return {
    root: (DEGREE_SEMITONES[degree] + shift + 12) % 12,
    intervals: [...chordDefinitions[quality].intervals],
    quality,
    degree,
  }
}

/** A progression's chords, in order. */
export const progressionChords = (progression: ChordProgression): Chord[] =>
  progression.chords.split(" ").map(parseChord)

/** The notation as shown: `b` as ♭, `m7b5` as ø7, `o` as °. */
export const chordNumeral = (text: string): string => {
  const { accidental, numeral, type } = notation(text)
  const shown =
    type === "m7b5" ? "ø7" : type === "o7" ? "°7" : type === "o" ? "°" : type
  return `${accidental === "b" ? "♭" : (accidental ?? "")}${numeral}${shown}`
}

const LETTERS = ["C", "D", "E", "F", "G", "A", "B"]
const LETTER_SEMITONES = [0, 2, 4, 5, 7, 9, 11]
const AVOIDED_SPELLINGS = new Set(["E#", "B#", "Cb", "Fb"])

/**
 * A chord's name in a key, in ASCII: `Bb`, `F#m7`, `Ddim`. The letter comes
 * from the degree, so bVII in C is Bb and not A#. A spelling that would need a
 * double accidental or an avoided note uses the plain note instead, so A#
 * major's V is F. `tonic` is 0 to 11.
 */
export const chordName = (tonic: number, chord: Chord): string => {
  const target = pitchClass(tonic + chord.root)
  // the tonic's letter is its plain name's, as the app's TONICS spell it
  const letter =
    (LETTERS.indexOf(pitchClassName(tonic)[0]) + chord.degree) % LETTERS.length
  // -6 to 5, how far the degree's letter is from the note
  const offset = pitchClass(target - LETTER_SEMITONES[letter] + 6) - 6
  const spelled =
    LETTERS[letter] + (offset === 1 ? "#" : offset === -1 ? "b" : "")
  const name =
    Math.abs(offset) > 1 || AVOIDED_SPELLINGS.has(spelled)
      ? pitchClassName(target)
      : spelled
  return name + chordDefinitions[chord.quality].suffix
}

export type ChordVoicing = "smooth" | "root"

export interface VoicingOptions {
  // the key note's pitch class, 0 to 11
  tonic: number
  // 1 to 4
  notesPerStep: number
  voicing: ChordVoicing
  // 2 to 6, where C4 is note 60 as in noteNumberToName
  octave: number
}

// A chord's lowest note stays this far around the key note, so a long
// progression can't climb away. The span is 13 semitones, so it holds every
// pitch class, and one of them twice.
const LOWEST_BELOW_KEY = 7
const LOWEST_ABOVE_KEY = 5

/**
 * Which of a chord's tones go in, in semitones above its root. A seventh chord
 * at three notes drops its fifth, because the seventh says more. The fourth of
 * a sus4 stands where a third would.
 */
const chordTones = (
  { intervals }: Pick<Chord, "intervals">,
  notes: number,
): number[] =>
  notes === 3 && intervals.length === 4
    ? [intervals[0], intervals[1], intervals[3]]
    : intervals.slice(0, notes)

/**
 * Each inversion of a chord, as whole shapes in semitones above its root. A
 * triad at four notes adds its inversion's own lowest note an octave up. Adding
 * the root an octave up instead would land on a key the inversion already has
 * wherever the root is on top, leaving a step with three different notes.
 */
const chordShapes = (
  chord: Pick<Chord, "intervals">,
  notes: number,
): number[][] => {
  const tones = chordTones(chord, notes)
  // The written root shape keeps the extension above the octave. Generate
  // close-position inversions from pitch classes so every shape stays sorted.
  const compound = tones.some((tone) => tone >= 12)
  const close = compound ? tones.map(pitchClass).sort((a, b) => a - b) : tones
  const inversions = close.map((_, inversion) => {
    const shape = [
      ...close.slice(inversion),
      ...close.slice(0, inversion).map((tone) => tone + 12),
    ]
    return shape.length < notes ? [...shape, shape[0] + 12] : shape
  })
  return compound ? [tones, ...inversions] : inversions
}

// the shape's placements whose lowest note is in range: one, or two at the
// pitch class the span holds twice
const placements = (
  chord: Pick<Chord, "root">,
  shape: number[],
  key: number,
): number[][] => {
  const lowest = chord.root + shape[0]
  const below = pitchClass(lowest + LOWEST_BELOW_KEY) - LOWEST_BELOW_KEY
  const offsets = below + 12 <= LOWEST_ABOVE_KEY ? [below, below + 12] : [below]
  return offsets.map((offset) =>
    shape.map((tone) => key + offset + tone - shape[0]),
  )
}

// root position: at or above the key note if up to LOWEST_ABOVE_KEY up, else
// an octave lower, so V in C is G3 and not G4
const rootPosition = (chord: Chord, notes: number, key: number): number[] => {
  const root =
    key + (chord.root <= LOWEST_ABOVE_KEY ? chord.root : chord.root - 12)
  return chordShapes(chord, notes)[0].map((tone) => root + tone)
}

const movement = (from: number[], to: number[]) =>
  to.reduce((sum, note, index) => sum + Math.abs(note - from[index]), 0)

/** All inversions considered by Smooth. The root is relative to the MIDI key. */
export const progressionVoicings = (
  chord: Pick<Chord, "root" | "intervals">,
  notes: number,
  key: number,
) => chordShapes(chord, notes).flatMap((shape) => placements(chord, shape, key))

// the placement moving least from the chord before, lowest to lowest and so
// on; a tie goes to the lower one
const smoothest = (
  chord: Chord,
  notes: number,
  key: number,
  before: number[],
): number[] =>
  progressionVoicings(chord, notes, key).reduce((best, each) => {
    const difference = movement(before, each) - movement(before, best)
    return difference < 0 || (difference === 0 && each[0] < best[0])
      ? each
      : best
  })

/**
 * One sorted list of notes per chord. Smooth starts in root position and takes
 * each later chord in the inversion moving least from the one before; Root
 * keeps every chord in root position. The key note is `12 × (octave + 1) +
 * tonic`, and every chord's lowest note stays within its range of that.
 */
export const voiceProgression = (
  chords: readonly Chord[],
  { tonic, notesPerStep, voicing, octave }: VoicingOptions,
): number[][] => {
  const key = 12 * (octave + 1) + tonic
  const notes = Math.min(4, Math.max(1, Math.round(notesPerStep)))
  const voiced: number[][] = []
  chords.forEach((chord, index) => {
    voiced.push(
      voicing === "root" || index === 0
        ? rootPosition(chord, notes, key)
        : smoothest(chord, notes, key, voiced[index - 1]),
    )
  })
  return voiced
}
