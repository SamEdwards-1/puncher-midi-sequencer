import { describe, expect, it } from "vitest"
import { createDefaultPatch } from "../entities/defaults"
import { sequencerScale } from "../entities/modulation"
import { EnvelopeJSON, MAX_STEPS, PatchJSON } from "../entities/types"
import {
  ChordImportOptions,
  chordImportPlan,
  chordImportStepLimit,
  firstFreeStep,
  importChordProgression,
} from "./chordCommands"

const OPTIONS: ChordImportOptions = {
  progression: "pop-axis",
  tonic: 0,
  fromStep: 0,
  notesPerStep: 3,
  voicing: "smooth",
  octave: 4,
  pace: "4th",
  wholeChord: false,
}

const withNotes = (
  patch: PatchJSON,
  notesByStep: Record<number, number[]>,
): PatchJSON => ({
  ...patch,
  steps: patch.steps.map((step, index) =>
    notesByStep[index] ? { ...step, notes: notesByStep[index] } : step,
  ),
})

const major = (tonic: number) =>
  sequencerScale({ tonic, name: "major" }, "down")

describe("importChordProgression", () => {
  it("writes each chord to its own step, with the pace and Notes per step", () => {
    const patch = importChordProgression(createDefaultPatch(), OPTIONS)
    expect(patch.steps.slice(0, 2).map(({ notes }) => notes)).toEqual([
      [60, 64, 67],
      [59, 62, 67],
    ])
    expect(patch.pace).toBe("4th")
    expect(patch.maxNotesPerStep).toBe(3)
  })

  it("returns the patch itself for an unknown progression", () => {
    const patch = createDefaultPatch()
    const unknown = { ...OPTIONS, progression: "nope" }
    expect(importChordProgression(patch, unknown)).toBe(patch)
    expect(chordImportPlan(patch, unknown)).toBeNull()
  })

  it("a jump and envelopes on a step survive the import", () => {
    const before = createDefaultPatch()
    const envelope: EnvelopeJSON = {
      id: 1,
      cc: 1,
      channel: 1,
      shape: "steps",
      points: [{ time: 0, value: 64 }],
    }
    const jump = { ...before.steps[0].jump, dest: 3 }
    const steps = [...before.steps]
    steps[0] = { ...steps[0], jump, envelopes: [envelope] }
    const patch = importChordProgression({ ...before, steps }, OPTIONS)
    expect(patch.steps[0].jump).toEqual(jump)
    expect(patch.steps[0].envelopes).toEqual([envelope])
  })

  it("a rest or a skip becomes a step that plays", () => {
    const before = createDefaultPatch()
    const steps = [...before.steps]
    steps[0] = { ...steps[0], state: "rest" }
    steps[1] = { ...steps[1], state: "skip" }
    const patch = importChordProgression({ ...before, steps }, OPTIONS)
    expect(patch.steps[0].state).toBe("normal")
    expect(patch.steps[1].state).toBe("normal")
  })

  it("the sequence grows to fit and never shrinks", () => {
    const small = { ...createDefaultPatch(), size: 2 }
    expect(importChordProgression(small, OPTIONS).size).toBe(4)
    const big = { ...createDefaultPatch(), size: 32 }
    expect(importChordProgression(big, OPTIONS).size).toBe(32)
  })

  it("growing never reveals old notes on a hidden step", () => {
    const hidden = withNotes({ ...createDefaultPatch(), size: 4 }, { 5: [72] })
    // asked to start past the end, it starts at the end instead
    const patch = importChordProgression(hidden, { ...OPTIONS, fromStep: 8 })
    expect(patch.size).toBe(8)
    expect(patch.steps[4].notes).toHaveLength(3)
    expect(patch.steps[5].notes).not.toEqual([72])
    expect(patch.steps[8].notes).toEqual([])
  })

  it("a progression too long for the room left is moved back, never cut", () => {
    const full = { ...createDefaultPatch(), size: MAX_STEPS }
    const patch = importChordProgression(full, {
      ...OPTIONS,
      fromStep: MAX_STEPS - 1,
    })
    expect(patch.steps[MAX_STEPS - 5].notes).toEqual([])
    expect(patch.steps[MAX_STEPS - 4].notes).toHaveLength(3)
    expect(patch.steps[MAX_STEPS - 1].notes).toHaveLength(3)
    expect(patch.steps).toHaveLength(MAX_STEPS)
  })

  it("a custom loop ending before the last chord is moved out to it", () => {
    const base = createDefaultPatch()
    const before = { ...base, loop: { mode: "custom" as const, end: 1 } }
    expect(importChordProgression(before, OPTIONS).loop.end).toBe(3)
    const longer = { ...base, loop: { mode: "custom" as const, end: 7 } }
    expect(importChordProgression(longer, OPTIONS).loop.end).toBe(7)
    const all = { ...base, loop: { mode: "all" as const, end: 1 } }
    expect(importChordProgression(all, OPTIONS).loop).toEqual(all.loop)
  })

  it("a scale that holds every chord note is kept, otherwise it is replaced", () => {
    const base = createDefaultPatch()
    // A minor's chords are all in C major
    const kept = chordImportPlan(
      { ...base, scale: major(0) },
      { ...OPTIONS, progression: "natural-minor", tonic: 9 },
    )
    expect(kept?.scale).toEqual(major(0))
    expect(kept?.scaleChanges).toBe(false)

    // Bb isn't in C major; the fit it had stays
    const replaced = chordImportPlan(
      { ...base, scale: major(0) },
      { ...OPTIONS, progression: "mixolydian-vamp" },
    )
    expect(replaced?.scale).toEqual(
      sequencerScale({ tonic: 0, name: "mixolydian" }, "down"),
    )
    expect(replaced?.scaleChanges).toBe(true)

    // no scale before: the progression's, with the fit Up
    const fromNone = importChordProgression({ ...base, scale: null }, OPTIONS)
    expect(fromNone.scale).toEqual(
      sequencerScale({ tonic: 0, name: "major" }, "up"),
    )
  })

  it("a progression with no scale clears the patch's scale", () => {
    const patch = importChordProgression(
      { ...createDefaultPatch(), scale: major(0) },
      { ...OPTIONS, progression: "twelve-bar", notesPerStep: 4 },
    )
    expect(patch.scale).toBeNull()
  })

  it("whole chord off leaves the voices identical", () => {
    const before = createDefaultPatch()
    expect(importChordProgression(before, OPTIONS).voices).toBe(before.voices)
  })

  it("whole chord on turns on only as many voices as there are notes", () => {
    const before = createDefaultPatch()
    const patch = importChordProgression(before, {
      ...OPTIONS,
      notesPerStep: 2,
      wholeChord: true,
    })
    expect(patch.voices.map(({ enabled }) => enabled).slice(0, 3)).toEqual([
      true,
      true,
      false,
    ])
    expect(patch.voices[1].rule).toBe("nth")
    expect(patch.voices[2]).toBe(before.voices[2])
  })
})

describe("chordImportPlan", () => {
  it("names the steps and counts what it replaces", () => {
    const patch = withNotes(createDefaultPatch(), { 1: [60], 9: [60] })
    const plan = chordImportPlan(patch, OPTIONS)
    expect(plan?.steps.map(({ name }) => name)).toEqual(["C", "G", "Am", "F"])
    expect(plan?.steps[2].quality).toBe("minor")
    expect(plan?.replaces).toBe(1)
    expect(plan?.size).toBe(patch.size)
  })
})

describe("the From step", () => {
  it("defaults to the step after the last holding notes within the sequence", () => {
    const base = { ...createDefaultPatch(), size: 8 }
    expect(firstFreeStep(base)).toBe(0)
    expect(firstFreeStep(withNotes(base, { 2: [60], 5: [60] }))).toBe(6)
    expect(firstFreeStep(withNotes(base, { 2: [60], 20: [60] }))).toBe(3)
  })

  it("stops at the end of the sequence and where the progression still fits", () => {
    const base = createDefaultPatch()
    expect(chordImportStepLimit({ ...base, size: 8 }, 4)).toBe(8)
    expect(chordImportStepLimit({ ...base, size: MAX_STEPS }, 4)).toBe(
      MAX_STEPS - 4,
    )
    expect(chordImportStepLimit({ ...base, size: 62 }, 12)).toBe(MAX_STEPS - 12)
  })
})
