import { describe, expect, it } from "vitest"
import { chordOfNotes } from "./chordOfNotes"

describe("chordOfNotes", () => {
  // MIDI notes, any order and octave, and the name the chord diagram shows
  it.each([
    ["major", [60, 64, 67], "C", 0],
    ["minor", [57, 60, 64], "Am", 9],
    ["diminished", [59, 62, 65], "Bdim", 11],
    ["augmented", [60, 64, 68], "Caug", 0],
    ["sus2", [62, 64, 69], "Dsus2", 2],
    ["sus4", [62, 67, 69], "Dsus4", 2],
    ["6", [60, 64, 67, 69], "C6", 0],
    ["m6", [57, 60, 64, 66], "Am6", 9],
    ["7", [55, 59, 62, 65], "G7", 7],
    ["maj7", [60, 64, 67, 71], "Cmaj7", 0],
    ["m7", [57, 60, 64, 67], "Am7", 9],
    ["m7b5", [59, 62, 65, 69], "Bm7b5", 11],
    ["dim7", [59, 62, 65, 68], "Bdim7", 11],
    ["a sharp root", [66, 70, 73], "F#", 6],
    ["octaves folded and doubled", [48, 64, 67, 72, 79], "C", 0],
  ])("names a %s chord", (_, notes, name, root) => {
    const chord = chordOfNotes(notes)
    expect(chord?.name).toBe(name)
    expect(chord?.root).toBe(root)
  })

  it("adds a bass that isn't the root after a slash", () => {
    expect(chordOfNotes([64, 67, 72])?.name).toBe("C/E")
    expect(chordOfNotes([64, 67, 72])?.root).toBe(0)
  })

  it("prefers the reading rooted on the lowest note when two fit", () => {
    // C E G A is both C6 and Am7; so is a sus2 also a sus4
    expect(chordOfNotes([57, 60, 64, 67])?.name).toBe("Am7")
    expect(chordOfNotes([60, 64, 67, 69])?.name).toBe("C6")
    expect(chordOfNotes([67, 69, 74])?.name).toBe("Gsus2")
  })

  it("names notes that make no chord by their note names, from the lowest", () => {
    const chord = chordOfNotes([66, 60, 62])
    expect(chord?.name).toBe("C D F#")
    expect(chord?.root).toBeNull()
    expect(chord?.type).toBeNull()
  })

  it("names one note by itself, however many octaves of it", () => {
    expect(chordOfNotes([57])).toMatchObject({ name: "A", root: 9 })
    expect(chordOfNotes([45, 57, 69])).toMatchObject({ name: "A", root: 9 })
  })

  it("is nothing with no notes", () => {
    expect(chordOfNotes([])).toBeNull()
  })

  it("lists the pitches from the root up, for the spoken name", () => {
    expect(chordOfNotes([60, 64, 69])?.pitches).toEqual([9, 0, 4])
  })
})
