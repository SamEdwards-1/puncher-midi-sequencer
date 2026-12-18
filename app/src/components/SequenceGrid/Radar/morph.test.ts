import { describe, expect, it } from "vitest"
import { morphOptions, tension } from "./morph"
import { motionInto } from "./motion"

describe("Radar morphs", () => {
  it("doesn't count octave doubles as extra tension or gaps as zero", () => {
    expect(tension([])).toBeNull()
    expect(tension([60, 72])).toBe(0)
    expect(tension([60, 64, 67, 72])).toBe(0)
    expect(tension([60, 64, 67, 71])).toBe(2)
    expect(tension([60, 64, 67, 70])).toBe(3)
  })
  it("keeps pitch classes throughout a movement drag and returns to the exact original", () => {
    const before = [60, 64, 67]
    const notes = [72, 64, 67]
    const options = morphOptions(before, notes, "movement")
    expect(options[0]).toEqual({ value: 0, notes: before })
    expect(options.find((o) => o.value === 12)?.notes).toBe(notes)
    for (const option of options) {
      expect(option.notes.map((n) => n % 12).sort()).toEqual([0, 4, 7])
      expect(motionInto([before, option.notes], 1)?.total).toBe(option.value)
    }
    expect(morphOptions([], notes, "movement")).toEqual([])
  })
  it("never snaps to a collapsed or out-of-range interval at MIDI boundaries", () => {
    for (const notes of [
      [0, 1],
      [126, 127],
      [0, 4, 7, 12],
      [117, 121, 124, 127],
    ]) {
      const options = morphOptions([], notes, "tension")
      expect(options.length).toBeGreaterThan(1)
      for (const o of options) {
        expect(new Set(o.notes).size).toBe(notes.length)
        expect(o.notes.every((n) => n >= 0 && n <= 127)).toBe(true)
        expect(tension(o.notes)).toBe(o.value)
      }
    }
  })
})
