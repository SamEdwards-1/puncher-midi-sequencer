import { describe, expect, it } from "vitest"
import { createDefaultPatch } from "./defaults"
import { defaultModulation } from "./modulation"
import { PatchSchema } from "./schema"
import { SequencerSetting } from "./types"
import { validate } from "./validate"

describe("PatchSchema", () => {
  it("preserves all sequencer modulation settings through JSON", () => {
    const patch = createDefaultPatch()
    const settings: SequencerSetting[] = [
      "pace",
      "maxNotesPerStep",
      "syncVoices",
    ]
    patch.modulations = settings.map((setting, index) =>
      defaultModulation(patch, { kind: "sequencer", setting }, 20 + index),
    )
    expect(PatchSchema(JSON.parse(JSON.stringify(patch))).modulations).toEqual(
      patch.modulations,
    )
  })
  it("rejects a sequencer modulation of a setting that is set once and left", () => {
    const patch = createDefaultPatch()
    for (const setting of [
      "size",
      "direction",
      "loop",
      "scale",
      "tonic",
      "transposeAmt",
      "transposeFit",
    ]) {
      patch.modulations = [
        {
          target: { kind: "sequencer", setting } as never,
          cc: 20,
          from: null,
          to: null,
        },
      ]
      expect(validate(PatchSchema, patch).ok, setting).toBe(false)
    }
  })

  it("accepts the default patch", () => {
    expect(validate(PatchSchema, createDefaultPatch()).ok).toBe(true)
  })

  it("rejects out-of-range values", () => {
    const patch = createDefaultPatch()
    patch.voices[0].channel = 17
    expect(validate(PatchSchema, patch).ok).toBe(false)

    const withBadNote = createDefaultPatch()
    withBadNote.steps[0].notes = [128]
    expect(validate(PatchSchema, withBadNote).ok).toBe(false)

    const withBadPace = createDefaultPatch()
    // biome-ignore lint/suspicious/noExplicitAny: testing invalid input
    ;(withBadPace as any).pace = "64th"
    expect(validate(PatchSchema, withBadPace).ok).toBe(false)
  })

  it("rejects a patch with the wrong number of steps or voices", () => {
    const short = createDefaultPatch()
    short.steps = short.steps.slice(0, 16)
    expect(validate(PatchSchema, short).ok).toBe(false)

    const fewVoices = createDefaultPatch()
    fewVoices.voices = fewVoices.voices.slice(0, 3)
    expect(validate(PatchSchema, fewVoices).ok).toBe(false)
  })

  describe("modulations", () => {
    const read = (modulations: unknown[]) => {
      const parsed = validate(PatchSchema, {
        ...createDefaultPatch(),
        modulations,
      })
      expect(parsed.ok).toBe(true)
      return parsed.ok ? parsed.value.modulations : undefined
    }

    it("reads a patch from before them as having none", () => {
      const { modulations: _, ...older } = createDefaultPatch()
      expect(PatchSchema(older).modulations).toEqual([])
    })

    it("reads an end the setting hasn't as its nearest value, or its first or last", () => {
      expect(
        read([
          {
            target: { kind: "voice", voice: 1, setting: "gate" },
            cc: 3,
            from: 0.52,
            to: "long",
          },
          {
            target: { kind: "voice", voice: 2, setting: "rule" },
            cc: 9,
            from: "hirajoshi",
            to: "random",
          },
        ]),
      ).toEqual([
        {
          target: { kind: "voice", voice: 1, setting: "gate" },
          cc: 3,
          from: 0.5,
          to: 1,
        },
        {
          target: { kind: "voice", voice: 2, setting: "rule" },
          cc: 9,
          from: "nth",
          to: "random",
        },
      ])
    })

    it("keeps the first of two for one setting", () => {
      const pace = { kind: "voice", voice: 0, setting: "pace" }
      expect(
        read([
          { target: pace, cc: 3, from: "8th", to: "4th" },
          { target: pace, cc: 9, from: "16th", to: "1bar" },
        ]),
      ).toEqual([{ target: pace, cc: 3, from: "8th", to: "4th" }])
    })

    it("swaps ends the wrong way round, so From is the low end", () => {
      const pace = { kind: "voice", voice: 0, setting: "pace" }
      expect(read([{ target: pace, cc: 3, from: "4th", to: "8th" }])).toEqual([
        { target: pace, cc: 3, from: "8th", to: "4th" },
      ])
    })

    it("rejects a setting that can't be modulated", () => {
      const parsed = validate(PatchSchema, {
        ...createDefaultPatch(),
        modulations: [
          {
            target: { kind: "voice", voice: 0, setting: "velocity" },
            cc: 3,
            from: 1,
            to: 127,
          },
        ],
      })
      expect(parsed.ok).toBe(false)
    })
  })
})
