import { describe, expect, it } from "vitest"
import { createDefaultPatch } from "../entities/defaults"
import { PatchJSON } from "../entities/types"
import {
  gridRows,
  gridWidth,
  loopEndIndex,
  playableSteps,
  positionOf,
  stepAfter,
  viewIndex,
} from "./loopRange"

const patchWith = (notes: Record<number, number[]>): PatchJSON => {
  const patch = createDefaultPatch()
  for (const [index, value] of Object.entries(notes)) {
    patch.steps[Number(index)].notes = value
  }
  return patch
}

describe("loopEndIndex", () => {
  it("recorded stops at the last step holding anything", () => {
    const patch = patchWith({ 0: [60], 5: [62] })
    expect(loopEndIndex(patch)).toBe(5)

    patch.steps[9].state = "rest"
    expect(loopEndIndex(patch)).toBe(9)

    // an envelope with no points sends nothing, so it doesn't count
    patch.steps[14].envelopes = [{ id: 2, cc: 74, channel: 1, points: [] }]
    expect(loopEndIndex(patch)).toBe(9)

    patch.steps[12].envelopes = [
      { id: 1, cc: 74, channel: 1, points: [{ time: 0, value: 100 }] },
    ]
    expect(loopEndIndex(patch)).toBe(12)
  })

  it("recorded falls back to step 0 when nothing is recorded", () => {
    expect(loopEndIndex(createDefaultPatch())).toBe(0)
  })

  it("all uses the whole grid for the current size", () => {
    const patch = patchWith({ 0: [60] })
    patch.loop.mode = "all"
    expect(loopEndIndex(patch)).toBe(63)
    patch.size = 16
    expect(loopEndIndex(patch)).toBe(15)
  })

  it("custom uses the chosen end, capped to the grid", () => {
    const patch = patchWith({ 0: [60] })
    patch.loop = { mode: "custom", end: 5 }
    expect(loopEndIndex(patch)).toBe(5)

    patch.size = 16
    patch.loop.end = 40
    expect(loopEndIndex(patch)).toBe(15)
  })
})

describe("playableSteps", () => {
  it("leaves out skipped steps", () => {
    const patch = patchWith({ 0: [60], 3: [62] })
    patch.steps[1].state = "skip"
    expect(playableSteps(patch, false)).toEqual([0, 2, 3])
  })

  it("applies flip when reading step state", () => {
    const patch = patchWith({ 0: [60], 9: [62] })
    // stored step 8 is (row 1, col 0); flipped it is visited at position 1
    patch.steps[8].state = "skip"
    expect(playableSteps(patch, false)).toContain(1)
    expect(playableSteps(patch, true)).not.toContain(1)
  })
})

// the stored steps a loop of `length` plays, in order, on a grid of `size`
const loopOrder = (size: number, length: number, flip = true) =>
  Array.from({ length }, (_, position) =>
    viewIndex(position, size, flip, length - 1),
  )

describe("viewIndex", () => {
  it("swaps rows and columns when the loop is the whole grid", () => {
    expect(viewIndex(1, 64, false, 63)).toBe(1)
    expect(viewIndex(1, 64, true, 63)).toBe(8)
    expect(viewIndex(8, 64, true, 63)).toBe(1)
    expect(viewIndex(1, 16, true, 15)).toBe(4)
    expect(viewIndex(5, 16, true, 15)).toBe(5)
  })

  it("reads a grid with a short last row a column at a time", () => {
    // 0 1 2
    // 3 4
    expect(loopOrder(5, 5)).toEqual([0, 3, 1, 4, 2])
    // 0 1 2 3
    // 4 5 6 7
    // 8 9
    expect(loopOrder(10, 10)).toEqual([0, 4, 8, 1, 5, 9, 2, 6, 3, 7])
    expect(loopOrder(1, 1)).toEqual([0])
  })

  // The default patch loops its recorded steps, often one row of a 4 × 4
  // grid: flipped over the whole grid it played steps 1, 5, 9 and 13, and
  // the 2, 3 and 4 the loop holds never sounded.
  it("plays only the loop's steps when a short loop is flipped", () => {
    expect(loopOrder(16, 4)).toEqual([0, 1, 2, 3])
    // two rows, steps 1–8: down each column as far as the loop goes
    expect(loopOrder(16, 8)).toEqual([0, 4, 1, 5, 2, 6, 3, 7])
    for (let size = 1; size <= 64; size++) {
      for (let length = 1; length <= size; length++) {
        expect(
          [...loopOrder(size, length)].sort((a, b) => a - b),
          `size ${size}, loop of ${length}`,
        ).toEqual(Array.from({ length }, (_, step) => step))
      }
    }
  })

  it("reads a loop ending part way along a row column by column", () => {
    // 0 1 2 3   steps 1–6 on a 4-wide grid: the first two columns are two
    // 4 5       deep, the last two one
    expect(loopOrder(16, 6)).toEqual([0, 4, 1, 5, 2, 3])
    // 0 1 2 3   steps 1–10
    // 4 5 6 7
    // 8 9
    expect(loopOrder(16, 10)).toEqual([0, 4, 8, 1, 5, 9, 2, 6, 3, 7])
    // a non-square grid, 17 steps 5 wide: steps 1–7
    expect(loopOrder(17, 7)).toEqual([0, 5, 1, 6, 2, 3, 4])
    // 8 wide: steps 1–11
    expect(loopOrder(64, 11)).toEqual([0, 8, 1, 9, 2, 10, 3, 4, 5, 6, 7])
  })

  it("leaves a step outside the loop where Flip off has it", () => {
    for (let position = 6; position < 16; position++) {
      expect(viewIndex(position, 16, true, 5)).toBe(position)
      expect(positionOf(position, 16, true, 5)).toBe(position)
    }
  })

  it("is undone by positionOf for every loop at any size, flipped or not", () => {
    // collected rather than asserted one by one: ~90,000 cases
    const misses: string[] = []
    for (let size = 1; size <= 64; size++) {
      for (let end = 0; end < size; end++) {
        for (const flip of [false, true]) {
          for (let position = 0; position < size; position++) {
            const step = viewIndex(position, size, flip, end)
            if (positionOf(step, size, flip, end) !== position) {
              misses.push(`size ${size}, end ${end}, flip ${flip}: ${position}`)
            }
          }
        }
      }
    }
    expect(misses.slice(0, 5)).toEqual([])
  })

  it("steps on in the order the sequence plays them", () => {
    const walk = (size: number, flip: boolean, end = size - 1) => {
      const steps = [0]
      while (steps.length < size) {
        steps.push(stepAfter(steps[steps.length - 1], size, flip, end))
      }
      return steps
    }
    expect(walk(16, false)).toEqual(Array.from({ length: 16 }, (_, i) => i))
    expect(walk(16, true)).toEqual([
      0, 4, 8, 12, 1, 5, 9, 13, 2, 6, 10, 14, 3, 7, 11, 15,
    ])
    expect(walk(10, true)).toEqual([0, 4, 8, 1, 5, 9, 2, 6, 3, 7])
    expect(stepAfter(15, 16, true, 15)).toBe(0)
    // within a loop of steps 1–6, then on along the rows past it
    expect(walk(16, true, 5)).toEqual([
      0, 4, 1, 5, 2, 3, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15,
    ])
  })
})

describe("the grid's shape", () => {
  it("is as near square as the steps allow", () => {
    expect([gridWidth(16), gridRows(16)]).toEqual([4, 4])
    expect([gridWidth(64), gridRows(64)]).toEqual([8, 8])
    expect([gridWidth(1), gridRows(1)]).toEqual([1, 1])
    expect([gridWidth(5), gridRows(5)]).toEqual([3, 2])
    expect([gridWidth(17), gridRows(17)]).toEqual([5, 4])
  })
})
