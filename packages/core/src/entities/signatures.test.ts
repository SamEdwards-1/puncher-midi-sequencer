import { describe, expect, it } from "vitest"
import {
  barAt,
  barStart,
  barsFrom,
  COMMON_METER,
  clockAt,
  meterOf,
  normalizeSignatures,
} from "./signatures"

// 4/4 for 32 bars, then 3/4: bar 33 starts on beat 128
const changeTo34 = meterOf([{ bar: 33, numerator: 3, denominator: 4 }])

describe("bar lines", () => {
  it("counts the bars after a change to 3/4 in three-beat bars", () => {
    expect(barStart(changeTo34, 33)).toBe(128)
    expect(barStart(changeTo34, 34)).toBe(131)
    expect(barAt(changeTo34, 130.5)).toMatchObject({ bar: 33, start: 128 })
    expect(barAt(changeTo34, 131)).toMatchObject({ bar: 34, start: 131 })
  })

  it("makes a bar of 7/8 three and a half beats and of 6/8 three", () => {
    expect(meterOf([{ bar: 1, numerator: 7, denominator: 8 }])[0].length).toBe(
      3.5,
    )
    expect(meterOf([{ bar: 1, numerator: 6, denominator: 8 }])[0].length).toBe(
      3,
    )
  })
})

describe("a pace counted in bars", () => {
  it("is four beats a bar in 4/4, from anywhere in the bar", () => {
    expect(barsFrom(COMMON_METER, 0, 1)).toBe(4)
    expect(barsFrom(COMMON_METER, 1.5, 2)).toBe(8)
  })

  it("lands on the bar line after a change of signature, not a beat past it", () => {
    // a 1-bar step on bar 32 lasts its 4 beats; the one on bar 33 lasts 3
    expect(barsFrom(changeTo34, 124, 1)).toBe(4)
    expect(barsFrom(changeTo34, 128, 1)).toBe(3)
    // two bars across the change: bar 32 (4) and bar 33 (3)
    expect(barsFrom(changeTo34, 124, 2)).toBe(7)
  })

  it("stops at the bar line when its point in the bar is past the end of a shorter bar", () => {
    // beat 3.5 of bar 32 has no match in a 3/4 bar 33: it runs to bar 34
    expect(124 + 3.5 + barsFrom(changeTo34, 127.5, 1)).toBe(131)
  })
})

describe("a patch's signatures", () => {
  it("leaves out a list that says nothing but 4/4, and a change to the signature already playing", () => {
    expect(
      normalizeSignatures([{ bar: 1, numerator: 4, denominator: 4 }]),
    ).toBeUndefined()
    expect(
      normalizeSignatures([
        { bar: 9, numerator: 3, denominator: 4 },
        { bar: 5, numerator: 3, denominator: 4 },
        { bar: 1, numerator: 4, denominator: 4 },
      ]),
    ).toEqual([{ bar: 5, numerator: 3, denominator: 4 }])
  })
})

describe("the clock", () => {
  it("counts bars and beats in the new signature from the bar where it changes", () => {
    // the issue's example: after a change to 3/4, 33.3.1 then 34.1.1
    expect(clockAt(changeTo34, 130)).toEqual({ bar: 33, beat: 3, sixteenth: 1 })
    expect(clockAt(changeTo34, 131)).toEqual({ bar: 34, beat: 1, sixteenth: 1 })
  })

  it("counts eighths in 6/8, two sixteenths each", () => {
    const sixEight = meterOf([{ bar: 1, numerator: 6, denominator: 8 }])
    expect(clockAt(sixEight, 2.75)).toEqual({ bar: 1, beat: 6, sixteenth: 2 })
    expect(clockAt(sixEight, 3)).toEqual({ bar: 2, beat: 1, sixteenth: 1 })
  })
})
