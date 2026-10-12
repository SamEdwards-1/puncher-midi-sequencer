import { describe, expect, it } from "vitest"
import { createDefaultPatch } from "../entities/defaults"
import { formatRhythm, withRhythmPreset } from "../entities/rhythmPresets"
import {
  applyRhythmPreset,
  deleteCustomPreset,
  saveCustomPreset,
  setEuclidean,
  setPatternStep,
  setVoice,
  transformPattern,
} from "./patchCommands"
import { PatternTransform } from "./patternTransforms"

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

  it("puts a preset on the selected dots only, at their places, keeping the length, pace and rule", () => {
    const before = setVoice(createDefaultPatch(), 0, { rule: "down" })
    // Tresillo, X..x..x., on dots 9 to 12 of the 16 all on
    const patch = applyRhythmPreset(before, 0, "tresillo", [8, 9, 10, 11])
    expect(played(patch)).toBe("xxxxxxxxX..xxxxx")
    expect(patch.voices[0]).toMatchObject({
      patternLength: 16,
      pace: "8th",
      rule: "down",
    })
  })

  it("transforms the selected dots among themselves", () => {
    const patch = setEuclidean(createDefaultPatch(), 0, 3, 8, 0)
    // x..x..x. with some of its dots selected
    const on = (kind: PatternTransform, dots: number[]) =>
      transformPattern(patch, 0, kind, Math.random, dots)
    expect(played(on("reverse", [0, 1, 2]))).toBe("..xx..x.")
    expect(played(on("invert", [1, 2]))).toBe("xxxx..x.")
    // as long as the selection, which keeps the pattern's length
    const doubled = on("double", [0, 1, 2, 3])
    expect(played(doubled)).toBe("xx....x.")
    expect(doubled.voices[0].patternLength).toBe(8)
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

describe("custom presets (#257)", () => {
  // voice 1 as E(3, 8) at 8th notes, its second dot ratcheted
  const source = () =>
    setVoice(
      setPatternStep(setEuclidean(createDefaultPatch(), 0, 3, 8, 0), 0, 3, {
        ratchet: 3,
      }),
      0,
      { pace: "8th" },
    )

  it("saves a voice's dots exactly, as long as its pattern, and its pace, in the next slot", () => {
    const patch = saveCustomPreset(source(), 0, "  My   groove ")
    expect(patch.customPresets).toEqual([
      {
        id: "custom-1",
        name: "My groove",
        pace: "8th",
        dots: source().voices[0].pattern.slice(0, 8),
      },
    ])
    // the next goes after it, even with the first deleted
    const second = saveCustomPreset(patch, 1, "Two")
    expect(second.customPresets?.map((preset) => preset.id)).toEqual([
      "custom-1",
      "custom-2",
    ])
    const third = saveCustomPreset(
      deleteCustomPreset(second, "custom-1"),
      1,
      "Three",
    )
    expect(third.customPresets?.map((preset) => preset.id)).toEqual([
      "custom-2",
      "custom-3",
    ])
  })

  it("puts a custom preset on another voice, every dot's options and its pace, or on selected dots", () => {
    const saved = saveCustomPreset(source(), 0, "Mine")
    const patch = applyRhythmPreset(saved, 2, "custom-1")
    expect(played(patch, 2)).toBe("x..x..x.")
    expect(patch.voices[2]).toMatchObject({ patternLength: 8, pace: "8th" })
    expect(patch.voices[2].pattern[3].ratchet).toBe(3)
    // on dots 9 to 12 only, at their own places in the preset
    const masked = applyRhythmPreset(saved, 2, "custom-1", [8, 9, 10, 11])
    expect(played(masked, 2).slice(8, 12)).toBe("x..x")
    expect(masked.voices[2].patternLength).toBe(16)
    // an empty slot changes nothing
    expect(applyRhythmPreset(saved, 2, "custom-2")).toBe(saved)
  })

  it("deletes a custom preset, and with none left the patch has no list", () => {
    const saved = saveCustomPreset(source(), 0, "Mine")
    expect(deleteCustomPreset(saved, "custom-5")).toBe(saved)
    const deleted = deleteCustomPreset(saved, "custom-1")
    expect("customPresets" in deleted).toBe(false)
  })

  it("saves nothing once all sixteen slots are held", () => {
    let patch = source()
    for (let count = 0; count < 16; count++) {
      patch = saveCustomPreset(patch, 0, `Preset ${count + 1}`)
    }
    expect(patch.customPresets).toHaveLength(16)
    expect(saveCustomPreset(patch, 0, "One too many")).toBe(patch)
  })
})
