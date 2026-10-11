import { createDefaultPatternStep, MAX_PATTERN_LENGTH } from "@midiseq/core"
import { describe, expect, it } from "vitest"
import { readPattern } from "./presets"

// a voice whose dots are `dots`, x on and . off, padded to sixteen
const voice = (dots: string) => ({
  patternLength: dots.length,
  pattern: Array.from({ length: MAX_PATTERN_LENGTH }, (_, index) => ({
    ...createDefaultPatternStep(),
    on: dots[index] === "x",
  })),
})

describe("readPattern", () => {
  it("reads a rhythm that isn't Euclidean as its hits and length, turned 0", () => {
    expect(readPattern(voice("x..xx.x."))).toMatchObject({
      hits: 4,
      length: 8,
      rotate: 0,
      euclidean: false,
      preset: undefined,
    })
  })

  it("names the preset a Euclidean rhythm is", () => {
    // bossa nova is E(5, 16) started on its third hit
    const reading = readPattern(voice("x..x..x...x..x.."))
    expect(reading).toMatchObject({
      hits: 5,
      length: 16,
      rotate: 6,
      euclidean: true,
    })
    expect(reading.preset?.name).toBe("Bossa nova")
  })

  it("finds how far a Euclidean rhythm is turned", () => {
    // the tresillo x..x..x. turned by one
    expect(readPattern(voice("..x..x.x"))).toMatchObject({
      hits: 3,
      length: 8,
      rotate: 1,
      euclidean: true,
    })
  })

  it("keeps the turn last drawn where a rhythm repeats", () => {
    // E(4, 8) turned 2 is E(4, 8): the turn drawn stays, to step on from
    expect(readPattern(voice("x.x.x.x."), 2).rotate).toBe(2)
    // but not one that no longer gives the dots
    expect(readPattern(voice("x.x.x.x."), 1).rotate).toBe(0)
    expect(readPattern(voice("x.x.x.x."), 9).rotate).toBe(0)
  })
})
