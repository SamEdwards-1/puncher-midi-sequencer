import { describe, expect, it } from "vitest"
import { formatRhythm, parseRhythm } from "../entities/rhythmPresets"
import { transformDots } from "./patternTransforms"

const run = (notation: string, kind: Parameters<typeof transformDots>[2]) => {
  const result = transformDots(
    parseRhythm(notation),
    notation.length,
    kind,
    () => 0,
  )
  return { notation: formatRhythm(result.dots), length: result.length }
}

describe("transformDots", () => {
  it("reverses, inverts, clears and fills", () => {
    expect(run("Xx..", "reverse").notation).toBe("..xX")
    expect(run("Xx..", "invert").notation).toBe("..xx")
    expect(run("Xx..", "clear").notation).toBe("....")
    expect(run("X...", "fill").notation).toBe("Xxxx")
  })

  it("mirrors the first half into the second", () => {
    expect(run("Xx......", "mirror").notation).toBe("Xx....xX")
    expect(run("xX...", "mirror").notation).toBe("xX.Xx")
  })

  it("doubles and halves the length", () => {
    expect(run("X.x.", "double")).toEqual({ notation: "XX..xx..", length: 8 })
    expect(run("xxxxxxxxxx", "double").length).toBe(16)
    expect(run("X.x.x.x.", "halve")).toEqual({ notation: "Xxxx", length: 4 })
    expect(run("x", "halve").length).toBe(1)
  })

  it("shuffles at the same density", () => {
    const result = run("X.x.x...", "random")
    expect(result.notation).not.toBe("X.x.x...")
    expect([...result.notation].filter((char) => char !== ".")).toHaveLength(3)
    expect(result.notation).toContain("X")
  })
})

describe("transformDots with held notes", () => {
  it("keeps notes joined where their dots stay side by side", () => {
    expect(run("x~..", "reverse").notation).toBe("..x~")
    expect(run("x~x~", "halve").notation).toBe("xx")
    expect(run("x~..", "double").notation).toBe("x~~~....")
    expect(run("x~...", "mirror").notation).toBe("x~.x~")
  })

  it("ends a note on the last dot left of it", () => {
    const result = transformDots(parseRhythm("x~.."), 4, "fill")
    expect(formatRhythm(result.dots)).toBe("x~xx")
    expect(result.dots[1].articulation).toBe("hold")
    const cleared = transformDots(parseRhythm("x~.."), 4, "reverse")
    expect(cleared.dots[3].articulation).toBe("hold")
  })
})
