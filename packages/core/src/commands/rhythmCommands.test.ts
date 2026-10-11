import { describe, expect, it } from "vitest"
import { createDefaultPatch } from "../entities/defaults"
import { formatRhythm } from "../entities/rhythmPresets"
import {
  applyRhythmPreset,
  setEuclidean,
  setPatternStep,
  setVoice,
  transformPattern,
  withRhythmPreset,
} from "./patchCommands"

const played = (patch: ReturnType<typeof createDefaultPatch>, voice = 0) =>
  formatRhythm(
    patch.voices[voice].pattern.slice(0, patch.voices[voice].patternLength),
  )

describe("rhythm commands", () => {
  it("applies a preset's dots, length, pace and rule", () => {
    const before = setPatternStep(createDefaultPatch(), 1, 0, { ratchet: 3 })
    const patch = applyRhythmPreset(before, 1, "arpeggio-run")
    const voice = patch.voices[1]
    expect(played(patch, 1)).toBe("xxxxxxx~")
    expect(voice.patternLength).toBe(8)
    expect(voice.pace).toBe("16th")
    expect(voice.rule).toBe("up")
    expect(voice.pattern[0].ratchet).toBe(1)
    expect(voice.pattern).toHaveLength(16)
    expect(voice.pattern[12]).toEqual(
      createDefaultPatch().voices[1].pattern[12],
    )
    expect(patch.voices[0]).toBe(before.voices[0])
  })

  it("keeps the rule when the preset has none, and applies conditions", () => {
    const ruled = setVoice(createDefaultPatch(), 0, { rule: "down" })
    const patch = applyRhythmPreset(ruled, 0, "fill-every-fourth")
    expect(patch.voices[0].rule).toBe("down")
    expect(patch.voices[0].pattern[12].condition).toBe("always")
    expect(patch.voices[0].pattern[13].condition).toBe("4:4")
    expect(applyRhythmPreset(ruled, 0, "nope")).toBe(ruled)
  })

  it("gives the voice a preset leaves, the voice itself untouched", () => {
    const voice = createDefaultPatch().voices[2]
    const before = structuredClone(voice)
    const next = withRhythmPreset(voice, "tresillo")
    expect(formatRhythm(next.pattern.slice(0, next.patternLength))).toBe(
      "X..x..x.",
    )
    expect(next.pace).toBe("16th")
    expect(voice).toEqual(before)
    expect(withRhythmPreset(voice, "nope")).toBe(voice)
  })

  it("sets a Euclidean rhythm, keeping each dot's options", () => {
    const before = setPatternStep(createDefaultPatch(), 0, 1, { ratchet: 2 })
    const patch = setEuclidean(before, 0, 3, 8, 0)
    expect(played(patch)).toBe("x..x..x.")
    expect(patch.voices[0].patternLength).toBe(8)
    expect(patch.voices[0].pattern[1]).toMatchObject({ on: false, ratchet: 2 })
    expect(setEuclidean(before, 0, 3, 40, 0).voices[0].patternLength).toBe(16)
  })

  it("transforms the played dots", () => {
    const patch = setEuclidean(createDefaultPatch(), 0, 3, 8, 0)
    expect(played(transformPattern(patch, 0, "reverse"))).toBe(".x..x..x")
    const doubled = transformPattern(patch, 0, "double")
    expect(doubled.voices[0].patternLength).toBe(16)
    expect(played(doubled)).toBe("xx....xx....xx..")
    expect(transformPattern(patch, 0, "halve").voices[0].patternLength).toBe(4)
    expect(transformPattern(patch, 0, "clear").voices[0].pattern[8].on).toBe(
      true,
    )
  })
})
