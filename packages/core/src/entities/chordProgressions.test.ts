import { ok, strictEqual } from "node:assert"
import { describe, expect, it } from "vitest"
import {
  CHORD_PROGRESSION_GROUPS,
  CHORD_PROGRESSIONS,
  ChordVoicing,
  chordName,
  chordNumeral,
  chordProgression,
  parseChord,
  progressionChords,
  voiceProgression,
} from "./chordProgressions"
import { SEQUENCER_SCALES, sequencerScale } from "./modulation"
import { voicedNote } from "./scale"

const TONICS = Array.from({ length: 12 }, (_, tonic) => tonic)
const VOICINGS: ChordVoicing[] = ["smooth", "root"]
const OCTAVES = [2, 4, 6]

// The complete option matrix, reused for each progression; voices are generated
// inside its test so failures and the unchanged deadline belong to that case.
const VOICING_OPTIONS = TONICS.flatMap((tonic) =>
  [1, 2, 3, 4].flatMap((notesPerStep) =>
    VOICINGS.flatMap((voicing) =>
      OCTAVES.map((octave) => ({ tonic, notesPerStep, voicing, octave })),
    ),
  ),
)

// the parent issue's "In C" column, the check on the numerals
const IN_C: [string, string][] = [
  ["pop-axis", "C G Am F"],
  ["axis-from-six", "Am F C G"],
  ["fifties", "C Am F G"],
  ["three-chord-rock", "C F G F"],
  ["country", "C F C G"],
  ["royal-road", "Fmaj7 G7 Em7 Am7"],
  ["stepwise-climb", "C Dm Em F"],
  ["falling-eight", "C G Am Em F C F G"],
  ["rock-cadence", "C Ab Bb C"],
  ["mixolydian-rock", "C Bb F C"],
  ["minor-axis", "Cm Ab Eb Bb"],
  ["aeolian-climb", "Cm Bb Ab Bb"],
  ["andalusian", "Cm Bb Ab G"],
  ["natural-minor", "Cm Fm Gm Cm"],
  ["harmonic-cadence", "Cm Fm G Cm"],
  ["minor-lift", "Cm Ab Bb Cm"],
  ["minor-wander", "Cm Eb Bb Fm"],
  ["minor-drift", "Cm Gm Ab Eb"],
  ["minor-fifths", "Cm Fm Bb Eb Ab Ddim G Cm"],
  ["two-five-one", "Dm7 G7 Cmaj7 Cmaj7"],
  ["minor-two-five-one", "Dm7b5 G7 Cm7 Cm7"],
  ["turnaround", "Cmaj7 Am7 Dm7 G7"],
  ["long-turnaround", "Em7 Am7 Dm7 G7"],
  ["circle-of-fifths", "Cmaj7 Fmaj7 Bm7b5 Em7 Am7 Dm7 G7 Cmaj7"],
  ["tritone-sub", "Dm7 Db7 Cmaj7 Cmaj7"],
  ["soul-descent", "Fmaj7 Em7 Dm7 Cmaj7"],
  ["twelve-bar", "C7 C7 C7 C7 F7 F7 C7 C7 G7 F7 C7 G7"],
  ["quick-change", "C7 F7 C7 C7 F7 F7 C7 C7 G7 F7 C7 G7"],
  ["eight-bar", "C7 G7 F7 F7 C7 G7 C7 G7"],
  ["minor-blues", "Cm7 Cm7 Cm7 Cm7 Fm7 Fm7 Cm7 Cm7 Ab7 G7 Cm7 G7"],
  ["dorian-vamp", "Cm7 F7"],
  ["phrygian-vamp", "Cm Db"],
  ["lydian-vamp", "C D"],
  ["mixolydian-vamp", "C Bb"],
  ["minor-vamp", "Cm Ab"],
  ["suspended", "Csus4 C"],
]

describe("the progression table", () => {
  it("has the 36 in the issue's order, running through the groups in order", () => {
    expect(CHORD_PROGRESSIONS.map(({ id }) => id)).toEqual(
      IN_C.map(([id]) => id),
    )
    const order = CHORD_PROGRESSIONS.map(({ group }) =>
      CHORD_PROGRESSION_GROUPS.indexOf(group),
    )
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(chordProgression("pop-axis")?.name).toBe("Pop axis")
    expect(chordProgression("nope")).toBeUndefined()
  })

  it.each(IN_C)("%s is named as the issue has it in C", (id, names) => {
    const progression = CHORD_PROGRESSIONS.find((each) => each.id === id)
    const chords = progression ? progressionChords(progression) : []
    expect(chords.map((chord) => chordName(0, chord)).join(" ")).toBe(names)
  })

  it("a progression with no scale really fits none of the listed scales", () => {
    const scaleless = CHORD_PROGRESSIONS.filter(({ scale }) => scale === null)
    expect(scaleless.length).toBeGreaterThan(0)
    for (const progression of scaleless) {
      const tones = progressionChords(progression).flatMap((chord) =>
        chord.intervals.map((interval) => (chord.root + interval) % 12),
      )
      const fitting = SEQUENCER_SCALES.filter(({ steps }) =>
        tones.every((tone) => steps.includes(tone)),
      )
      expect(fitting, progression.id).toEqual([])
    }
  })
})

describe("chord notation", () => {
  it.each([
    ["V", 7, [0, 4, 7], "major", 4],
    ["vi", 9, [0, 3, 7], "minor", 5],
    ["bVII", 10, [0, 4, 7], "major", 6],
    ["bII7", 1, [0, 4, 7, 10], "dominant7", 1],
    ["ii7", 2, [0, 3, 7, 10], "minor7", 1],
    ["IVmaj7", 5, [0, 4, 7, 11], "major7", 3],
    ["viim7b5", 11, [0, 3, 6, 10], "halfDiminished7", 6],
    ["iio", 2, [0, 3, 6], "diminished", 1],
    ["Isus4", 0, [0, 5, 7], "sus4", 0],
  ])("parses %s", (text, root, intervals, quality, degree) => {
    expect(parseChord(text)).toEqual({ root, intervals, quality, degree })
  })

  it("refuses a numeral in mixed case or an unknown type", () => {
    expect(() => parseChord("Iv")).toThrow()
    expect(() => parseChord("Ixyz")).toThrow()
  })

  it.each([
    ["bVII", "♭VII"],
    ["viim7b5", "viiø7"],
    ["iio", "ii°"],
    ["bII7", "♭II7"],
    ["Imaj7", "Imaj7"],
  ])("shows %s as %s", (text, shown) => {
    expect(chordNumeral(text)).toBe(shown)
  })

  it("the flat seventh in C is spelled B flat, not A sharp", () => {
    expect(chordName(0, parseChord("bVII"))).toBe("Bb")
  })

  it("a spelling that would need E sharp or a double sharp uses the plain note", () => {
    expect(chordName(10, parseChord("V"))).toBe("F") // in A#, not E#
    expect(chordName(3, parseChord("iii"))).toBe("Gm") // in D#, not F##
    expect(chordName(6, parseChord("iii7"))).toBe("A#m7") // an ordinary sharp
  })
})

describe("voicing", () => {
  it.each(
    CHORD_PROGRESSIONS,
  )("$id preserves every voicing invariant", (progression) => {
    const chords = progressionChords(progression)
    const scales = TONICS.map((tonic) => {
      if (progression.scale === null) return null
      const scale = sequencerScale({ tonic, name: progression.scale }, "up")
      ok(
        scale,
        `${progression.id}: tonic ${tonic}, unknown scale ${progression.scale}`,
      )
      return scale
    })
    for (const options of VOICING_OPTIONS) {
      const voiced = voiceProgression(chords, options)
      const key = 12 * (options.octave + 1) + options.tonic
      const scale = scales[options.tonic]
      const context = `${progression.id}: tonic ${options.tonic}, ${options.notesPerStep} notes, ${options.voicing}, octave ${options.octave}`
      for (let step = 0; step < voiced.length; step++) {
        const notes = voiced[step]
        const where = `${context}, step ${step + 1}`
        strictEqual(
          new Set(notes).size,
          options.notesPerStep,
          `${where}: distinct note count`,
        )
        ok(
          notes[0] - key >= -7 && notes[0] - key <= 5,
          `${where}: lowest note ${notes[0]} outside key ${key} -7..+5`,
        )
        for (let place = 0; place < notes.length; place++) {
          const note = notes[place]
          const at = `${where}, note ${place + 1}`
          if (place > 0)
            ok(
              notes[place - 1] <= note,
              `${at}: notes are not in ascending order`,
            )
          if (scale !== null)
            strictEqual(
              voicedNote(scale, note, 0, "up"),
              note,
              `${at}: changed by scale fit`,
            )
          if (
            step > 0 &&
            options.voicing === "smooth" &&
            options.notesPerStep > 1
          ) {
            const previous = voiced[step - 1][place]
            ok(
              Math.abs(note - previous) <= 7,
              `${at}: smooth motion ${previous} -> ${note} exceeds 7 semitones`,
            )
          }
        }
      }
    }
  })

  it("keeps the extension in a four-note voicing and its inversions in pitch order", () => {
    for (const [token, extension] of [
      ["I9", 14],
      ["I11", 17],
      ["I13", 21],
      ["I7b9", 13],
      ["I7#9", 15],
    ] as const) {
      const chord = parseChord(token)
      const options = {
        tonic: 0,
        notesPerStep: 4,
        octave: 4,
        voicing: "smooth" as const,
      }
      const [root, , inverted] = voiceProgression(
        [chord, parseChord("vi"), chord],
        options,
      )
      expect(root).toEqual([60, 64, 70, 60 + extension])
      expect(inverted).toEqual([...inverted].sort((a, b) => a - b))
      expect(new Set(inverted.map((n) => n % 12))).toEqual(
        new Set(root.map((n) => n % 12)),
      )
    }
  })

  it("a seventh chord at three notes keeps its seventh", () => {
    const [notes] = voiceProgression([parseChord("V7")], {
      tonic: 0,
      notesPerStep: 3,
      voicing: "root",
      octave: 4,
    })
    expect(notes).toEqual([55, 59, 65]) // G3 B3 F4
  })

  it("root position keeps the root lowest, with V below the key note", () => {
    const chords = ["I", "IV", "V", "vi"].map(parseChord)
    expect(
      voiceProgression(chords, {
        tonic: 0,
        notesPerStep: 3,
        voicing: "root",
        octave: 4,
      }),
    ).toEqual([
      [60, 64, 67],
      [65, 69, 72],
      [55, 59, 62],
      [57, 60, 64],
    ])
  })

  it("root position at four notes tops a triad with its root, a seventh chord with its seventh", () => {
    const voice = (text: string) =>
      voiceProgression([parseChord(text)], {
        tonic: 0,
        notesPerStep: 4,
        voicing: "root",
        octave: 4,
      })[0]
    expect(voice("I")).toEqual([60, 64, 67, 72])
    expect(voice("Imaj7")).toEqual([60, 64, 67, 71])
    expect(voice("Isus4")).toEqual([60, 65, 67, 72])
  })

  it("smooth starts in root position and moves least: C to G keeps the shared G", () => {
    const voiced = voiceProgression(["I", "V"].map(parseChord), {
      tonic: 0,
      notesPerStep: 3,
      voicing: "smooth",
      octave: 4,
    })
    expect(voiced).toEqual([
      [60, 64, 67],
      [59, 62, 67],
    ])
  })

  it("a triad at four notes compares inversions with their own lowest note on top", () => {
    const voiced = voiceProgression(["I", "IV"].map(parseChord), {
      tonic: 0,
      notesPerStep: 4,
      voicing: "smooth",
      octave: 4,
    })
    // F's second inversion, C F A C, keeps both Cs of C E G C
    expect(voiced[1]).toEqual([60, 65, 69, 72])
  })

  it("a tie goes to the lower one", () => {
    // from C4 F4, E4 G4 and G3 E4 both move 6, and E4 G4 is tried first
    const voiced = voiceProgression(["Isus4", "iii"].map(parseChord), {
      tonic: 0,
      notesPerStep: 2,
      voicing: "smooth",
      octave: 4,
    })
    expect(voiced).toEqual([
      [60, 65],
      [55, 64],
    ])
  })
})
