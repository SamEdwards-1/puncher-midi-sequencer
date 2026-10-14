import { describe, expect, it } from "vitest"
import { voiceTimeline } from "./timeline"

const brief = (timeline: ReturnType<typeof voiceTimeline>) => ({
  slots: timeline.slots.map(({ dot, start, end, repeat }) => [
    dot,
    start,
    end,
    repeat,
  ]),
  seams: timeline.seams,
})

describe("a voice's dots against the roll", () => {
  it("seams where the pattern comes round again, not at the step's start", () => {
    // a three-dot pattern come in at its second dot, a dot an eighth of the
    // step: round again at dot 1 twice before the step ends
    const visits = [1, 2, 0, 1, 2, 0, 1, 2].map((dot, index) => ({
      dot,
      start: index / 8,
    }))
    const { slots, seams } = brief(
      voiceTimeline(visits, {
        firstDot: 1,
        patternLength: 3,
        dotLength: 1 / 8,
      }),
    )
    expect(seams).toEqual([2, 5])
    // each dot's later passes are its repeats; the last runs on a dot's length
    expect(slots.map(([dot, , , repeat]) => [dot, repeat])).toEqual([
      [1, false],
      [2, false],
      [0, false],
      [1, true],
      [2, true],
      [0, true],
      [1, true],
      [2, true],
    ])
    expect(slots[7].slice(1, 3)).toEqual([7 / 8, 1])
  })

  it("works out a muted voice's dots from its pace, the engine giving none", () => {
    const { slots, seams } = brief(
      voiceTimeline(null, { firstDot: 4, patternLength: 6, dotLength: 0.3 }),
    )
    // four dots fall in the step, the fourth starting before its end
    expect(slots.map(([dot, start]) => [dot, start])).toEqual([
      [4, 0],
      [5, 0.3],
      [0, 0.6],
      [1, 0.8999999999999999],
    ])
    expect(seams).toEqual([2])
  })

  it("draws no dots on a step the voice's long pace passes over", () => {
    expect(
      voiceTimeline([], { firstDot: 0, patternLength: 16, dotLength: 8 }).slots,
    ).toEqual([])
  })
})
