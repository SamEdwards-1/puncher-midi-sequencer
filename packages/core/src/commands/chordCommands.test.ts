import { describe, expect, it } from "vitest"
import { createDefaultPatch } from "../entities/defaults"
import { sequencerScale } from "../entities/modulation"
import { EnvelopeJSON, MAX_STEPS, PatchJSON } from "../entities/types"
import {
  ChordImportOptions,
  chordImportPlan,
  chordPlacement,
  importChordProgression,
} from "./chordCommands"

const OPTIONS: ChordImportOptions = {
  progression: "pop-axis",
  tonic: 0,
  selection: [],
  notesPerStep: 3,
  voicing: "smooth",
  octave: 4,
  pace: "4th",
  wholeChord: false,
}

const sixteen = () => ({ ...createDefaultPatch(), size: 16 })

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
    const patch = importChordProgression(sixteen(), OPTIONS)
    expect(patch.steps.slice(0, 2).map(({ notes }) => notes)).toEqual([
      [60, 64, 67],
      [59, 62, 67],
    ])
    expect(patch.pace).toBe("4th")
    expect(patch.maxNotesPerStep).toBe(3)
  })

  it("returns the patch itself for an unknown progression", () => {
    const patch = sixteen()
    const unknown = { ...OPTIONS, progression: "nope" }
    expect(importChordProgression(patch, unknown)).toBe(patch)
    expect(chordImportPlan(patch, unknown)).toBeNull()
  })

  it("a chord step is new, so it plays and has no jump or envelopes", () => {
    const before = sixteen()
    const steps = [...before.steps]
    const envelope: EnvelopeJSON = {
      id: 1,
      cc: 1,
      channel: 1,
      shape: "steps",
      points: [{ time: 0, value: 64 }],
    }
    steps[0] = {
      ...steps[0],
      state: "skip",
      envelopes: [envelope],
      jump: { ...steps[0].jump, dest: 3 },
    }
    const patch = importChordProgression(
      { ...before, steps },
      { ...OPTIONS, selection: [0, 1] },
    )
    expect(patch.steps[0].state).toBe("normal")
    expect(patch.steps[0].envelopes).toEqual([])
    expect(patch.steps[0].jump.dest).toBeNull()
  })

  it("one step selected: later notes move along, none replaced", () => {
    const before = withNotes(sixteen(), { 3: [50], 4: [51] })
    const patch = importChordProgression(before, {
      ...OPTIONS,
      selection: [3],
    })
    expect(patch.steps[3].notes).toEqual([50])
    expect(patch.steps[4].notes).toHaveLength(3)
    expect(patch.steps[8].notes).toEqual([51])
    expect(patch.size).toBe(before.size + 4)
  })

  it("chords landing on empty steps fill them, not growing the sequence", () => {
    const before = withNotes(sixteen(), {
      0: [50],
      1: [51],
      2: [52],
      3: [53],
      4: [54],
    })
    const plan = chordImportPlan(before, { ...OPTIONS, selection: [4] })
    expect(plan?.size).toBe(16)
    const patch = importChordProgression(before, { ...OPTIONS, selection: [4] })
    expect(patch.size).toBe(16)
    expect(
      patch.steps.slice(5, 9).every(({ notes }) => notes.length === 3),
    ).toBe(true)
  })

  it("an empty run before content is filled, only the chords left over push it later", () => {
    const before = withNotes(sixteen(), { 0: [50], 2: [52] })
    const patch = importChordProgression(before, { ...OPTIONS, selection: [0] })
    expect(patch.size).toBe(19)
    expect(patch.steps[1].notes).toHaveLength(3)
    expect(patch.steps[4].notes).toHaveLength(3)
    expect(patch.steps[5].notes).toEqual([52])
  })

  it.each([
    ["longer", [2, 3], 18],
    ["as long", [2, 3, 4, 5], 16],
    ["shorter", [2, 3, 4, 5, 6, 7], 14],
  ])("several selected are replaced by a progression %s, later steps moved to fit", (_, selection, size) => {
    const before = withNotes(sixteen(), {
      2: [40],
      3: [41],
      8: [52],
    })
    const patch = importChordProgression(before, { ...OPTIONS, selection })
    expect(patch.size).toBe(size)
    expect(patch.steps[2].notes).toHaveLength(3)
    expect(patch.steps[5].notes).toHaveLength(3)
    expect(patch.steps[6 + size - 16 + 2].notes).toEqual([52])
  })

  it("an empty pattern fills from step 1, leaving no empty step before the chords", () => {
    const empty = sixteen()
    expect(chordPlacement(empty, [0])).toEqual({ at: 0, removed: [] })
    expect(chordPlacement(empty, [2, 3])).toEqual({ at: 0, removed: [] })
    const patch = importChordProgression(empty, { ...OPTIONS, selection: [0] })
    expect(patch.steps[0].notes).toHaveLength(3)
    expect(patch.steps[3].notes).toHaveLength(3)
  })

  it("nothing selected: after the last step with notes, or at an empty sequence's start", () => {
    const empty = sixteen()
    expect(chordPlacement(empty, [])).toEqual({ at: 0, removed: [] })
    const filled = withNotes({ ...empty, size: 8 }, { 2: [60], 20: [60] })
    expect(chordPlacement(filled, [])).toEqual({ at: 3, removed: [] })
  })

  it("growing never reveals old notes on a hidden step", () => {
    const hidden = withNotes({ ...sixteen(), size: 4 }, { 0: [60], 5: [72] })
    const patch = importChordProgression(hidden, { ...OPTIONS, selection: [3] })
    expect(patch.size).toBe(8)
    expect(patch.steps[9].notes).toEqual([72])
  })

  it("a new patch, full of empty steps, still takes one", () => {
    const fresh = createDefaultPatch()
    expect(fresh.size).toBe(MAX_STEPS)
    const patch = importChordProgression(fresh, { ...OPTIONS, selection: [0] })
    expect(patch.size).toBe(MAX_STEPS)
    expect(patch.steps[0].notes).toHaveLength(3)
  })

  it("a progression too long for the room left changes nothing and says so", () => {
    const full = withNotes({ ...sixteen(), size: MAX_STEPS - 3 }, { 60: [60] })
    expect(chordImportPlan(full, OPTIONS)?.fits).toBe(false)
    expect(importChordProgression(full, OPTIONS)).toBe(full)
  })

  it("a custom loop ending before the last chord is moved out to it", () => {
    const base = sixteen()
    const before = {
      ...withNotes(base, { 5: [60] }),
      loop: { mode: "custom" as const, end: 1 },
    }
    expect(
      importChordProgression(before, { ...OPTIONS, selection: [5] }).loop.end,
    ).toBe(9)
    const longer = {
      ...withNotes(base, { 0: [60], 1: [61] }),
      loop: { mode: "custom" as const, end: 7 },
    }
    // past the insert, it moves along with the steps
    expect(
      importChordProgression(longer, { ...OPTIONS, selection: [0] }).loop.end,
    ).toBe(11)
    const all = { ...base, loop: { mode: "all" as const, end: 1 } }
    expect(importChordProgression(all, OPTIONS).loop).toEqual(all.loop)
  })

  it("a scale that holds every chord note is kept, otherwise it is replaced", () => {
    const base = sixteen()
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
      { ...sixteen(), scale: major(0) },
      { ...OPTIONS, progression: "twelve-bar", notesPerStep: 4 },
    )
    expect(patch.scale).toBeNull()
  })

  it("whole chord off leaves the voices identical", () => {
    const before = sixteen()
    expect(importChordProgression(before, OPTIONS).voices).toBe(before.voices)
  })

  it("whole chord on turns on only as many voices as there are notes", () => {
    const before = sixteen()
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
  it("names the steps and counts the notes it replaces", () => {
    const patch = withNotes(sixteen(), { 1: [60], 9: [60] })
    const plan = chordImportPlan(patch, { ...OPTIONS, selection: [0, 1] })
    expect(plan?.steps.map(({ name }) => name)).toEqual(["C", "G", "Am", "F"])
    expect(plan?.steps[2].quality).toBe("minor")
    expect(plan?.replaces).toBe(1)
    expect(plan?.size).toBe(patch.size + 2)
  })
})
