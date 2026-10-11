import { describe, expect, it } from "vitest"
import { firstPatch } from "./firstPatch"
import { SequencerStore } from "./SequencerStore"

describe("the first patch", () => {
  it("is what a new store opens with, a copy of its own each time", () => {
    const one = new SequencerStore()
    const two = new SequencerStore()
    expect(one.patch).toEqual(firstPatch())
    expect(one.patch).not.toBe(two.patch)
  })
})
