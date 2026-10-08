import { describe, expect, it } from "vitest"
import { firstPatch } from "./firstPatch"
import { SequencerStore } from "./SequencerStore"

describe("the first patch", () => {
  it("is Bitter Flare, its four chords played by all four voices", () => {
    const patch = firstPatch()
    expect(patch.name).toBe("Bitter Flare")
    expect(patch.steps.slice(0, 4).map((step) => step.notes)).toEqual([
      [57, 60, 64, 67],
      [53, 57, 60, 64],
      [48, 52, 55, 60],
      [55, 59, 62, 67],
    ])
    expect(patch.voices.map((voice) => voice.enabled)).toEqual([
      true,
      true,
      true,
      true,
    ])
  })

  it("is what a new store opens with, a copy of its own each time", () => {
    const one = new SequencerStore()
    const two = new SequencerStore()
    expect(one.patch).toEqual(firstPatch())
    expect(one.patch).not.toBe(two.patch)
  })
})
