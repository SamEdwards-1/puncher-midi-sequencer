import { describe, expect, it } from "vitest"
import { bands, cyclesPerStep } from "./reach"

describe("the reach band", () => {
  it("runs from where the voice is for as many dots as the step reaches", () => {
    expect(bands(6, 4, 16)).toEqual([[6, 4]])
    expect(bands(0, 6, 6)).toEqual([[0, 6]])
  })

  it("breaks at the pattern's end and carries on from its first dot", () => {
    expect(bands(14, 4, 16)).toEqual([
      [14, 2],
      [0, 2],
    ])
    expect(bands(15, 2, 16)).toEqual([
      [15, 1],
      [0, 1],
    ])
  })

  it("starts from where the voice has come round to", () => {
    expect(bands(20, 2, 16)).toEqual([[4, 2]])
  })
})

describe("the cycles a step", () => {
  const shown = (...args: Parameters<typeof cyclesPerStep>) =>
    cyclesPerStep(...args).shown

  it("counts whole times round", () => {
    expect(shown("8th", "8th", 1)).toBe("1×")
    expect(shown("1bar", "16th", 16)).toBe("1×")
    expect(shown("1bar", "16th", 8)).toBe("2×")
  })

  it("draws a share of the pattern as a fraction", () => {
    expect(shown("4th", "16th", 16)).toBe("¼×")
    expect(shown("1bar", "16th", 6)).toBe("2⅔×")
    expect(shown("4th", "8thT", 9)).toBe("⅓×")
  })

  it("spells out a fraction with no character of its own", () => {
    expect(shown("4th", "8thT", 16)).toBe("³⁄₁₆×")
    expect(shown("1bar", "16th", 11)).toBe("1⁵⁄₁₁×")
    expect(shown("1bar", "16th", 15)).toBe("1¹⁄₁₅×")
  })

  it("rounds a fraction too long for the margin, keeping it exact besides", () => {
    expect(cyclesPerStep("1bar", "32ndD", 13)).toEqual({
      exact: "1²⁵⁄₃₉×",
      shown: "1.64×",
    })
    expect(cyclesPerStep("16bar", "32ndD", 13)).toEqual({
      exact: "26¹⁰⁄₃₉×",
      shown: "26.3×",
    })
    expect(cyclesPerStep("2ndT", "32ndD", 13)).toEqual({
      exact: "⁶⁴⁄₁₁₇×",
      shown: "0.55×",
    })
  })
})
