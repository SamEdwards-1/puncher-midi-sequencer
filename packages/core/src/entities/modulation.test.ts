import { describe, expect, it } from "vitest"
import {
  addEnvelope,
  deleteCustomPreset,
  saveCustomPreset,
  setEuclidean,
  setPatternStep,
  setVoice,
} from "../commands/patchCommands"
import { UNDEFINED_CCS } from "../midi/ccNames"
import { createDefaultPatch } from "./defaults"
import {
  defaultModulation,
  inModulationRange,
  modulatedAction,
  modulatedDot,
  modulatedSequencer,
  modulatedSettings,
  modulatedVoice,
  modulationCC,
  modulationChoices,
  modulationOf,
  modulationRange,
  modulationStops,
  modulationValueAt,
  nextModulationCC,
  SEQUENCER_SCALES,
  snapToModulation,
  stepPace,
  voiceSwitchedOn,
} from "./modulation"
import { ModulationJSON, ModulationTarget, PatchJSON } from "./types"

const VOICE_PACE: ModulationTarget = {
  kind: "voice",
  voice: 0,
  setting: "pace",
}

// seven paces, 4th to 16th with the dotted and triplet ones between
const paces: ModulationJSON = {
  target: VOICE_PACE,
  cc: 3,
  from: "4th",
  to: "16th",
}

const withModulation = (
  patch: PatchJSON,
  modulation: ModulationJSON,
  values: [step: number, value: number][] = [],
): PatchJSON =>
  values.reduce(
    (next, [step, value]) =>
      addEnvelope(next, step, {
        cc: modulation.cc,
        channel: 1,
        points: [{ time: 0, value }],
      }),
    { ...patch, modulations: [...patch.modulations, modulation] },
  )

describe("a modulation", () => {
  it("runs through the setting's values from its first to its last", () => {
    expect(modulationRange(paces)).toEqual([
      "4th",
      "8thD",
      "4thT",
      "8th",
      "16thD",
      "8thT",
      "16th",
    ])
  })

  it("spreads them evenly across the CC, the first at 0 and the last at 127", () => {
    expect(modulationStops(paces).map(({ cc }) => cc)).toEqual([
      0, 21, 42, 64, 85, 106, 127,
    ])
    expect(modulationValueAt(paces, 0)).toBe("4th")
    expect(modulationValueAt(paces, 64)).toBe("8th")
    expect(modulationValueAt(paces, 127)).toBe("16th")
  })

  it("takes a CC value between two values to the nearer", () => {
    expect(modulationValueAt(paces, 10)).toBe("4th")
    expect(modulationValueAt(paces, 11)).toBe("8thD")
  })

  it("runs backwards when it starts from the later value", () => {
    const transposes: ModulationJSON = {
      target: { kind: "voice", voice: 1, setting: "transposeAmt" },
      cc: 3,
      from: 12,
      to: -12,
    }
    expect(modulationValueAt(transposes, 0)).toBe(12)
    expect(modulationValueAt(transposes, 127)).toBe(-12)
    expect(modulationValueAt(transposes, 64)).toBe(0)
  })

  it("snaps a CC value to the nearest that stands for a value", () => {
    expect(snapToModulation(paces, 30)).toBe(21)
    expect(snapToModulation(paces, 33)).toBe(42)
    expect(snapToModulation(paces, 127)).toBe(127)
  })

  it("gives the CC value for a setting, or the nearer end for one it doesn't reach", () => {
    expect(modulationCC(paces, "8th")).toBe(64)
    // slower than the range starts, and faster than it ends
    expect(modulationCC(paces, "1bar")).toBe(0)
    expect(modulationCC(paces, "32nd")).toBe(127)
    expect(inModulationRange(paces, "8th")).toBe(true)
    expect(inModulationRange(paces, "1bar")).toBe(false)
  })

  it("reaches every value of every setting, each at a CC value of its own", () => {
    const targets: ModulationTarget[] = [
      "enabled",
      "pace",
      "gate",
      "rule",
      "transposeAmt",
      "transposeFit",
      "patternLength",
    ]
      .map(
        (setting) => ({ kind: "voice", voice: 0, setting }) as ModulationTarget,
      )
      .concat(
        [
          "pace",
          "scale",
          "transposeFit",
          "size",
          "direction",
          "loop",
          "transposeAmt",
          "maxNotesPerStep",
          "syncVoices",
        ].map(
          (setting) => ({ kind: "sequencer", setting }) as ModulationTarget,
        ),
        { kind: "action", setting: "hold" },
        { kind: "action", setting: "sync", voice: 0 },
      )
    for (const target of targets) {
      const choices = modulationChoices(target)
      const all = {
        target,
        cc: 3,
        from: choices[0],
        to: choices[choices.length - 1],
      }
      const stops = modulationStops(all)
      expect(stops.length, target.setting).toBe(choices.length)
      expect(new Set(stops.map(({ cc }) => cc)).size, target.setting).toBe(
        choices.length,
      )
      for (const { value, cc } of stops) {
        expect(modulationValueAt(all, cc)).toEqual(value)
      }
    }
  })

  it("moves through the ten scales and none, and the twelve tonics apart", () => {
    const scales = modulationChoices({ kind: "sequencer", setting: "scale" })
    expect(SEQUENCER_SCALES).toHaveLength(10)
    expect(scales).toHaveLength(11)
    expect(scales[0]).toBeNull()
    expect(scales[1]).toBe("major")
    expect(modulationChoices({ kind: "sequencer", setting: "tonic" })).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
    ])
  })

  it("starts across all of a setting's values, or for a scale it has, its ten", () => {
    const patch = createDefaultPatch()
    // with no scale, none and the ten
    const none = defaultModulation(
      patch,
      { kind: "sequencer", setting: "scale" },
      9,
    )
    expect(none.from).toBeNull()
    expect(none.to).toBe("minorBlues")
    expect(modulationRange(none)).toHaveLength(11)
    expect(defaultModulation(patch, VOICE_PACE, 3)).toEqual({
      target: VOICE_PACE,
      cc: 3,
      from: "16bar",
      to: "32ndT",
    })
    patch.scale = {
      tonic: 2,
      name: "dorian",
      steps: [0, 2, 3, 5, 7, 9, 10],
      fit: "up",
    }
    const scale = defaultModulation(
      patch,
      { kind: "sequencer", setting: "scale" },
      9,
    )
    expect(scale.from).toBe("major")
    expect(scale.to).toBe("minorBlues")
  })
})

describe("the CC a new modulation is offered", () => {
  it("is the first undefined controller", () => {
    expect(nextModulationCC(createDefaultPatch())).toBe(3)
    expect(UNDEFINED_CCS.slice(0, 5)).toEqual([3, 9, 14, 15, 20])
  })

  it("skips those a modulation, an envelope or a mod output that is on uses", () => {
    let patch = withModulation(createDefaultPatch(), paces)
    patch = addEnvelope(patch, 4, {
      cc: 9,
      channel: 2,
      points: [{ time: 0, value: 1 }],
    })
    expect(nextModulationCC(patch)).toBe(14)
    patch.modOuts[0] = { ...patch.modOuts[0], enabled: true, cc: 14 }
    expect(nextModulationCC(patch)).toBe(15)
  })
})

describe("modulated settings", () => {
  it("follow the CC's envelope on a step that has one, and are their own elsewhere", () => {
    const patch = withModulation(createDefaultPatch(), paces, [[2, 127]])
    expect(modulatedVoice(patch, 0, 2, 0).pace).toBe("16th")
    expect(modulatedVoice(patch, 0, 3, 0).pace).toBe("8th")
    // another voice's pace is its own
    expect(modulatedVoice(patch, 1, 2, 0).pace).toBe("8th")
  })

  it("read the envelope at the time asked for", () => {
    let patch = withModulation(createDefaultPatch(), paces)
    patch = addEnvelope(patch, 0, {
      cc: 3,
      channel: 1,
      shape: "steps",
      points: [
        { time: 0, value: 0 },
        { time: 1, value: 127 },
      ],
    })
    expect(modulatedVoice(patch, 0, 0, 0.5).pace).toBe("4th")
    expect(modulatedVoice(patch, 0, 0, 1).pace).toBe("16th")
  })

  it("move the sequencer to a scale, with its steps", () => {
    const patch = withModulation(
      createDefaultPatch(),
      {
        target: { kind: "sequencer", setting: "scale" },
        cc: 3,
        from: null,
        to: "minor",
      },
      [
        [0, 127],
        [1, 0],
      ],
    )
    expect(modulatedSequencer(patch, 0, 0).scale).toEqual({
      tonic: 0,
      name: "minor",
      steps: [0, 2, 3, 5, 7, 8, 10],
      fit: "up",
    })
    expect(modulatedSequencer(patch, 1, 0).scale).toBeNull()
  })

  it("make a step last as long as the sequencer's pace as it lands", () => {
    const patch = withModulation(
      createDefaultPatch(),
      {
        target: { kind: "sequencer", setting: "pace" },
        cc: 3,
        from: "1bar",
        to: "4th",
      },
      [[4, 0]],
    )
    expect(stepPace(patch, 4)).toBe("1bar")
    expect(stepPace(patch, 5)).toBe("8th")
  })

  it("are listed as a step has them, with the CC value standing for each", () => {
    const sequencerPace: ModulationJSON = {
      target: { kind: "sequencer", setting: "pace" },
      cc: 9,
      from: "1bar",
      to: "4th",
    }
    let patch = withModulation(
      withModulation(createDefaultPatch(), paces),
      sequencerPace,
    )
    const ramp = [
      { time: 0, value: 0 },
      { time: 1, value: 127 },
    ]
    patch = addEnvelope(patch, 0, { cc: 3, channel: 1, points: ramp })
    patch = addEnvelope(patch, 0, { cc: 9, channel: 1, points: ramp })

    expect(modulatedSettings(patch, 0, 1)).toEqual([
      { target: VOICE_PACE, cc: 3, ccValue: 127, value: "16th" },
      // read only as the step lands, so as it was then
      { target: sequencerPace.target, cc: 9, ccValue: 0, value: "1bar" },
    ])
    // a step without their envelopes modulates nothing
    expect(modulatedSettings(patch, 1, 0)).toEqual([])
  })

  it("turn an action on or off, a voice's Sync for that voice alone", () => {
    const sync = (voice: 0 | 1) =>
      ({ kind: "action", setting: "sync", voice }) as const
    let patch = withModulation(
      createDefaultPatch(),
      { target: sync(1), cc: 3, from: false, to: true },
      [
        [0, 127],
        [1, 0],
      ],
    )
    patch = addEnvelope(patch, 2, {
      cc: 3,
      channel: 1,
      points: [
        { time: 0, value: 127 },
        { time: 1, value: 0 },
      ],
    })
    expect(modulatedAction(patch, 0, 0, sync(1))).toBe(true)
    expect(modulatedAction(patch, 1, 0, sync(1))).toBe(false)
    // no envelope, or another voice's Sync: as the button has it
    expect(modulatedAction(patch, 3, 0, sync(1))).toBeUndefined()
    expect(modulatedAction(patch, 0, 0, sync(0))).toBeUndefined()
    expect(modulationOf(patch, sync(0))).toBeUndefined()
    // read only as the step lands, so as it was then
    expect(modulatedSettings(patch, 2, 1)).toMatchObject([
      { target: sync(1), ccValue: 127, value: true },
    ])
  })

  it("switch a voice on or off, and say whether it plays anywhere", () => {
    const enabled = {
      kind: "voice",
      voice: 1,
      setting: "enabled",
    } as const
    const off = createDefaultPatch()
    expect(off.voices[1].enabled).toBe(false)
    expect(voiceSwitchedOn(off, 1)).toBe(false)
    const modulation = { target: enabled, cc: 3, from: false, to: true }
    // an envelope that only keeps it off doesn't make it play
    const kept = withModulation(off, modulation, [[0, 10]])
    expect(modulatedVoice(kept, 1, 0, 0).enabled).toBe(false)
    expect(voiceSwitchedOn(kept, 1)).toBe(false)
    const patch = withModulation(off, modulation, [
      [0, 10],
      [1, 127],
    ])
    expect(modulatedVoice(patch, 1, 1, 0).enabled).toBe(true)
    // a step without the envelope leaves it as its switch is
    expect(modulatedVoice(patch, 1, 2, 0).enabled).toBe(false)
    expect(voiceSwitchedOn(patch, 1)).toBe(true)
    expect(voiceSwitchedOn(patch, 2)).toBe(false)
  })
})

describe("a modulated rhythm", () => {
  // the dots a voice plays, x on and . off
  const shape = (voice: {
    pattern: { on: boolean }[]
    patternLength: number
  }) =>
    voice.pattern
      .slice(0, voice.patternLength)
      .map((dot) => (dot.on ? "x" : "."))
      .join("")

  // Voice 1 at 16ths over `length` dots, hand-edited, and a bar-long step 1
  // whose Preset envelope steps through `values` at their times.
  const presetPatch = (
    length: number,
    values: [time: number, value: string | null][],
  ) => {
    let patch = setPatternStep(createDefaultPatch(), 0, 0, { ratchet: 3 })
    patch.pace = "1bar"
    patch.voices[0] = {
      ...patch.voices[0],
      pace: "16th",
      patternLength: length,
    }
    const preset = defaultModulation(
      patch,
      { kind: "voice", voice: 0, setting: "preset" },
      30,
    )
    patch = { ...patch, modulations: [preset] }
    return addEnvelope(patch, 1, {
      cc: preset.cc,
      channel: 1,
      points: values.map(([time, value]) => ({
        time,
        value: modulationCC(preset, value),
      })),
    })
  }

  it("puts a preset on only the dots that start while the envelope holds it, keeping the voice's length, pace and rule", () => {
    // As drawn for the first half of the bar, Offbeats (.x.x.x.x, at 8ths)
    // from beat 2
    const patch = presetPatch(16, [
      [0, null],
      [2, "offbeats"],
    ])

    expect(modulatedDot(patch, 0, 0, 1, 0)).toBeNull()
    expect(modulatedDot(patch, 0, 4, 1, 1)).toBeNull()
    // the preset's dots at their own places, repeated over the voice's 16
    expect(modulatedDot(patch, 0, 8, 1, 2)?.on).toBe(false)
    expect(modulatedDot(patch, 0, 9, 1, 2.25)?.on).toBe(true)
    expect(modulatedVoice(patch, 0, 1, 2.25)).toBe(patch.voices[0])
    expect(modulatedDot(patch, 0, 0, 0, 0)).toBeNull()
  })

  it("returns a preset to the envelope's starting value once the voice's pattern has come round", () => {
    // four 16ths go round in a beat of the bar-long step
    const changed = presetPatch(4, [
      [0, null],
      [0.5, "offbeats"],
    ])
    expect(modulatedDot(changed, 0, 2, 1, 0.5)?.on).toBe(false)
    expect(modulatedDot(changed, 0, 2, 1, 1.5)).toBeNull()

    const changedBack = presetPatch(4, [
      [0, "offbeats"],
      [0.5, null],
    ])
    expect(modulatedDot(changedBack, 0, 2, 1, 0.5)).toBeNull()
    expect(modulatedDot(changedBack, 0, 2, 1, 1.5)?.on).toBe(false)
  })

  it("plays a custom preset's dots where the envelope names its slot, and the dots as drawn for a slot the patch doesn't hold", () => {
    // voice 2's x.x saved as custom-1, which a new Preset range ends on
    let patch = setVoice(createDefaultPatch(), 1, { patternLength: 3 })
    patch = setPatternStep(patch, 1, 1, { on: false })
    patch = saveCustomPreset(patch, 1, "Saved")
    const preset = defaultModulation(
      patch,
      { kind: "voice", voice: 0, setting: "preset" },
      30,
    )
    expect(preset.to).toBe("custom-1")
    patch = { ...patch, modulations: [preset] }
    patch = addEnvelope(patch, 1, {
      cc: preset.cc,
      channel: 1,
      points: [{ time: 0, value: modulationCC(preset, "custom-1") }],
    })
    expect(modulatedDot(patch, 0, 0, 1, 0)?.on).toBe(true)
    expect(modulatedDot(patch, 0, 1, 1, 0)?.on).toBe(false)
    expect(modulatedDot(patch, 0, 4, 1, 0)?.on).toBe(false)
    // and as drawn once the slot is empty
    const deleted = deleteCustomPreset(patch, "custom-1")
    expect(modulatedDot(deleted, 0, 1, 1, 0)).toBeNull()
  })

  it("leaves hand-edited dots as drawn where a step's Euclidean value is their own, and redraws them keeping options where it isn't", () => {
    let patch = setEuclidean(createDefaultPatch(), 0, 3, 8, 0)
    patch = setPatternStep(patch, 0, 0, { accent: "+", ratchet: 2 })
    const hits = defaultModulation(
      patch,
      { kind: "voice", voice: 0, setting: "euclidHits" },
      31,
    )
    patch = withModulation(patch, hits, [
      [0, modulationCC(hits, 3)],
      [1, modulationCC(hits, 5)],
    ])

    expect(modulatedVoice(patch, 0, 0, 0)).toBe(patch.voices[0])
    const redrawn = modulatedVoice(patch, 0, 1, 0)
    expect(shape(redrawn)).toBe("x.xx.xx.")
    expect(redrawn.pattern[0]).toMatchObject({ accent: "+", ratchet: 2 })
  })
})
