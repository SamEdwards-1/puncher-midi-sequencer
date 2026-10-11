import { describe, expect, it } from "vitest"
import { createDefaultVoice } from "./defaults"
import { PACE_BEATS } from "./paces"
import {
  formatRhythm,
  GHOST_PROBABILITY,
  parseRhythm,
  RHYTHM_PRESET_GROUPS,
  RHYTHM_PRESET_SECTIONS,
  RHYTHM_PRESETS,
  recognizePattern,
} from "./rhythmPresets"
import { MAX_PATTERN_LENGTH } from "./types"

const voiceWith = (notation: string) => {
  const dots = parseRhythm(notation)
  const voice = createDefaultVoice(0)
  return {
    ...voice,
    pattern: voice.pattern.map((dot, index) => dots[index] ?? dot),
    patternLength: dots.length,
  }
}

describe("rhythm presets", () => {
  it("has unique ids, known groups and paces, and dots that fit", () => {
    expect(new Set(RHYTHM_PRESETS.map((preset) => preset.id)).size).toBe(
      RHYTHM_PRESETS.length,
    )
    for (const preset of RHYTHM_PRESETS) {
      expect(RHYTHM_PRESET_GROUPS).toContain(preset.group)
      expect(PACE_BEATS[preset.pace]).toBeDefined()
      expect(preset.dots.length).toBeLessThanOrEqual(MAX_PATTERN_LENGTH)
    }
  })

  it("puts every group in exactly one section", () => {
    const placed = RHYTHM_PRESET_SECTIONS.flatMap((section) => section.groups)
    expect([...placed].sort()).toEqual([...RHYTHM_PRESET_GROUPS].sort())
    expect(RHYTHM_PRESET_SECTIONS.map((section) => section.id)).toEqual([
      "percussion",
      "melody",
    ])
  })

  it("round-trips every preset through parse and format", () => {
    for (const preset of RHYTHM_PRESETS) {
      expect(formatRhythm(parseRhythm(preset.dots))).toBe(preset.dots)
    }
  })

  it("recognizes every preset as itself", () => {
    for (const preset of RHYTHM_PRESETS) {
      expect(recognizePattern(voiceWith(preset.dots))).toEqual({
        kind: "preset",
        id: preset.id,
      })
    }
  })
})

describe("parseRhythm", () => {
  it("reads each character", () => {
    const [on, accent, ghost, off, joined] = parseRhythm("xXo.x~")
    expect(on).toMatchObject({ on: true, accent: "none", probability: 100 })
    expect(accent.accent).toBe("+")
    expect(ghost.probability).toBe(GHOST_PROBABILITY)
    expect(off.on).toBe(false)
    expect(joined.articulation).toBe("tie")
    expect(parseRhythm("x~~").map((dot) => dot.articulation)).toEqual([
      "tie",
      "tie",
      "hold",
    ])
  })

  it("refuses what it cannot read", () => {
    expect(() => parseRhythm("")).toThrow()
    expect(() => parseRhythm("x".repeat(17))).toThrow()
    expect(() => parseRhythm("~x")).toThrow()
    expect(() => parseRhythm(".~")).toThrow()
    expect(() => parseRhythm("xq")).toThrow()
  })
})

describe("recognizePattern", () => {
  it("ignores accents and options", () => {
    expect(recognizePattern(voiceWith("x..x..x."))).toEqual({
      kind: "preset",
      id: "tresillo",
    })
  })

  it("finds a Euclidean rhythm at its rotation", () => {
    expect(recognizePattern(voiceWith("..x..x.x"))).toEqual({
      kind: "euclidean",
      hits: 3,
      length: 8,
      rotate: 1,
    })
    expect(recognizePattern(voiceWith("xx......"))).toBeNull()
  })
})
