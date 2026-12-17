import { stepEvents } from "@midiseq/core"
import { describe, expect, it } from "vitest"
import { firstPatch } from "./firstPatch"
import { SequencerStore } from "./SequencerStore"

describe("the first patch", () => {
  it("doesn't drop a Voice 2 downbeat or flatten its pickups as the four chords change", () => {
    const patch = firstPatch()
    for (const step of [0, 1, 2, 3]) {
      const hits = stepEvents(patch, step).flatMap((event) =>
        event.type === "noteOn" && event.voice === 1
          ? [[event.beat, event.velocity]]
          : [],
      )
      expect(hits).toEqual([
        [0, 112],
        [1, 100],
        [1.5, 74],
        [2, 106],
        [3, 100],
        [3.5, 80],
      ])
    }
  })
  it("keeps Voice 2 on all four beats with quieter pickups into beats three and one", () => {
    const bass = firstPatch().voices[1]
    expect(bass).toMatchObject({
      enabled: true,
      rule: "lowest",
      pace: "8th",
      patternLength: 8,
    })
    const bar = bass.pattern.slice(0, bass.patternLength)
    expect(bar.map((dot) => dot.on)).toEqual([
      true,
      false,
      true,
      true,
      true,
      false,
      true,
      true,
    ])
    for (const i of [0, 2, 4, 6]) {
      expect(bar[i]).toMatchObject({
        probability: 100,
        condition: "always",
        ratchet: 1,
      })
      expect(bar[i].velocityOffset).toBeGreaterThan(
        Math.max(bar[3].velocityOffset, bar[7].velocityOffset),
      )
    }
  })
  it("is what a new store opens with, a copy of its own each time", () => {
    const one = new SequencerStore()
    const two = new SequencerStore()
    expect(one.patch).toEqual(firstPatch())
    expect(one.patch).not.toBe(two.patch)
  })
})
