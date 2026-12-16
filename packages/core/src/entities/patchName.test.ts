import { describe, expect, it } from "vitest"
import { generatePatchName } from "./patchName"

describe("generatePatchName", () => {
  it("is two capitalised words", () => {
    for (let index = 0; index < 50; index++) {
      expect(generatePatchName()).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/)
    }
  })

  it("takes the first and last words at the ends of the range", () => {
    expect(generatePatchName(() => 0)).toBe("Amber Anchor")
    expect(generatePatchName(() => 0.999999)).toBe("Winter Wren")
  })

  it("offers at least 16,000 distinct short names without repeated words", () => {
    const first = new Set<string>()
    const second = new Set<string>()
    for (let i = 0; i < 256; i++) {
      const [a, b] = generatePatchName(() => i / 256).split(" ")
      first.add(a)
      second.add(b)
    }
    expect(first.size * second.size).toBeGreaterThanOrEqual(16_000)
    for (const word of first) expect(second.has(word)).toBe(false)
    for (const word of [...first, ...second])
      expect(word.length).toBeLessThanOrEqual(9)
  })
})
