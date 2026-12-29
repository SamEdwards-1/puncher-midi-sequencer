import { readFileSync, writeFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { saveCustomPreset, setStepNotes } from "../commands/patchCommands"
import { Engine } from "../engine/Engine"
import { createDefaultPatch } from "../entities/defaults"
import { createDemoPatch } from "../entities/demoPatch"
import { modulationValueAt } from "../entities/modulation"
import { PatchJSON, StepJSON, VoiceJSON } from "../entities/types"
import {
  createFile,
  FILE_VERSION,
  parseFile as parseFileOnce,
  serializeFile,
} from "./file"
import {
  createPatternsFile,
  parsePatternsFile,
  serializePatterns,
} from "./patterns"

// === The native file corpus (#429) ===
// Every file this suite opens, with what parseFile made of it, is the corpus
// the VST3 plugin's Rust port of these migrations must reproduce: the last
// test below writes fixtures/native-files-v1.json, and
// packages/engine-wasm/src/document/tests.rs reads it with include_str!. So a
// new migration test here joins the native corpus, and the Rust tests fail
// until the port follows. savedAt is dropped first (it changes every run and
// parseFile ignores it). Rewrite after an intended change with
//   UPDATE_NATIVE_FILES=1 pnpm --dir packages/core exec vitest run src/file/file.test.ts
// It needs the whole file run: a filtered run (-t) leaves the corpus short.
const corpus = new Map<string, ReturnType<typeof parseFileOnce>>()
const withoutSavedAt = (text: string): string => {
  try {
    const json = JSON.parse(text)
    if (typeof json === "object" && json !== null && "savedAt" in json) {
      delete json.savedAt
      return JSON.stringify(json)
    }
  } catch {
    // not JSON: kept as it is, a case of its own
  }
  return text
}
// key order doesn't make two patches different
const sorted = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(sorted)
    : typeof value === "object" && value !== null
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((key) => [
              key,
              sorted((value as Record<string, unknown>)[key]),
            ]),
        )
      : value
const parseFile = (text: string) => {
  const kept = withoutSavedAt(text)
  corpus.set(kept, parseFileOnce(kept))
  return parseFileOnce(text)
}

it("retains independent voice scales in both patches and pattern files", () => {
  const patch = createDefaultPatch()
  const scale = {
    tonic: 1,
    name: "custom",
    steps: [0, 4, 7],
    fit: "up" as const,
  }
  patch.voices[2].scale = scale
  const file = parseFile(serializeFile(createFile(patch)))
  const patterns = parsePatternsFile(
    serializePatterns(createPatternsFile(patch)),
  )
  expect(file.ok && file.patch.voices[2].scale).toEqual(scale)
  expect(patterns.ok && patterns.voices[2].scale).toEqual(scale)
  expect(file.ok && file.patch.voices[0].scale).toBeUndefined()
})

// Every sequencer and voice setting moved off its default, each voice
// differently, with every dot option in use somewhere.
const everySettingChanged = (): PatchJSON => {
  const patch = createDefaultPatch()
  const pick = <T>(options: readonly T[], index: number) =>
    options[index % options.length]
  return {
    ...patch,
    name: "Everything",
    size: 16,
    loop: { mode: "custom", end: 11 },
    maxNotesPerStep: 3,
    syncVoices: !patch.syncVoices,
    pace: "16thT",
    direction: "random+",
    transposeAmt: -7,
    transposeFit: "down",
    tempo: 93.5,
    scale: {
      tonic: 9,
      name: "harmonicMinor",
      steps: [0, 2, 3, 5, 7, 8, 11],
      fit: "exclude",
    },
    steps: patch.steps.map((step, index) =>
      index === 5
        ? {
            notes: [48, 52],
            envelopes: [
              {
                id: 1,
                cc: 74,
                channel: 9,
                points: [
                  { time: 0, value: 90 },
                  { time: 0.25, value: 12 },
                  { time: 0.25, value: 127 },
                  { time: 1 / 3, value: 64 },
                ],
              },
            ],
            state: "rest",
            jump: {
              rule: { kind: "every", n: 3 },
              probability: 100,
              dest: 2,
              normal: 7,
            },
          }
        : step,
    ),
    voices: patch.voices.map((voice, index) => ({
      enabled: !voice.enabled,
      pace: pick(["32ndT", "2ndD", "8thD", "16bar"] as const, index),
      gate: 0.35,
      rule: pick(["fall", "updown+", "random", "highest"] as const, index),
      transposeAmt: index * 5 - 12,
      transposeFit: pick(
        ["exclude", "ignore", "down", "exclude"] as const,
        index,
      ),
      patternLength: 3 + index * 4,
      pattern: voice.pattern.map((_, dot) => ({
        on: (dot + index) % 3 !== 0,
        articulation: pick(["hold", "tie", "none"] as const, dot + index),
        accent: pick(["+", "-", "none"] as const, dot + index),
        velocityOffset: pick([0, 7, -12, 30] as const, dot + index),
        ratchet: pick([2, 3, 4, 1] as const, dot + index),
        probability: pick([50, 25, 90, 100] as const, dot + index),
        condition: pick(["2:2", "1x", "notLast", "always"] as const, dot),
      })),
      velocity: 20 + index,
      channel: 16 - index,
      program: 40 + index,
    })),
    modulations: [
      {
        target: { kind: "voice", voice: 2, setting: "pace" },
        cc: 3,
        from: "32nd",
        to: "4th",
      },
      {
        target: { kind: "voice", voice: 0, setting: "gate" },
        cc: 9,
        from: 0.2,
        to: 0.85,
      },
      {
        target: { kind: "sequencer", setting: "pace" },
        cc: 14,
        from: "16th",
        to: "4th",
      },
      {
        target: { kind: "action", setting: "sync", voice: 1 },
        cc: 15,
        from: false,
        to: true,
      },
      {
        target: { kind: "action", setting: "flip" },
        cc: 20,
        from: false,
        to: true,
      },
    ],
  }
}

describe("the file format", () => {
  it("round-trips a patch exactly", () => {
    const patch = setStepNotes(createDemoPatch(), 9, [60, 64, 67])
    const text = serializeFile(createFile(patch, { selectedStep: 9 }))
    const result = parseFile(text)

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.patch).toEqual(patch)
      expect(result.file.ui?.selectedStep).toBe(9)
    }
  })

  it("keeps every sequencer setting, voice setting and dot", () => {
    const patch = everySettingChanged()
    const result = parseFile(serializeFile(createFile(patch)))

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.patch).toEqual(patch)
    }
  })

  it("tests every setting there is, so a new one can't slip past", () => {
    // a setting added later fails here until it is varied above, and so
    // proven to survive a save
    const before = createDefaultPatch()
    const after = everySettingChanged()
    const differs = (a: unknown, b: unknown) =>
      JSON.stringify(a) !== JSON.stringify(b)

    const sequencer = Object.keys(before).filter(
      (key) => !["version", "modOuts"].includes(key),
    ) as (keyof PatchJSON)[]
    for (const key of sequencer) {
      expect(differs(before[key], after[key]), key).toBe(true)
    }
    for (const [index, voice] of before.voices.entries()) {
      for (const key of Object.keys(voice) as (keyof typeof voice)[]) {
        expect(differs(voice[key], after.voices[index][key]), key).toBe(true)
      }
    }
    const dots = after.voices.flatMap((voice) => voice.pattern)
    const defaultDot = before.voices[0].pattern[0]
    for (const key of Object.keys(defaultDot) as (keyof typeof defaultDot)[]) {
      const values = new Set(dots.map((dot) => dot[key]))
      expect(values.size, `dot ${key}`).toBeGreaterThan(1)
    }
  })

  it("reads the note count a file was saved with, within today's range", () => {
    const patch = createDemoPatch()
    const text = serializeFile(createFile(patch))
    const saved = (maxNotesPerStep: unknown) => {
      const file = JSON.parse(text)
      if (maxNotesPerStep === undefined) {
        delete file.patch.maxNotesPerStep
      } else {
        file.patch.maxNotesPerStep = maxNotesPerStep
      }
      const result = parseFile(JSON.stringify(file))
      return result.ok
        ? result.patch.maxNotesPerStep
        : `refused: ${result.error}`
    }

    expect(saved(2)).toBe(2)
    // more than a note per voice, from when the limit went to sixteen
    expect(saved(16)).toBe(4)
    // and from when it was fixed at four and not written at all
    expect(saved(undefined)).toBe(4)
  })

  it("reads a size saved as a named grid as its count of steps", () => {
    const text = serializeFile(createFile(createDemoPatch()))
    const saved = (size: unknown) => {
      const file = JSON.parse(text)
      file.patch.size = size
      const result = parseFile(JSON.stringify(file))
      return result.ok ? result.patch.size : "refused"
    }

    expect(saved("small")).toBe(16)
    expect(saved("large")).toBe(64)
    expect(saved(23)).toBe(23)
    expect(saved(0)).toBe("refused")
    expect(saved(65)).toBe("refused")
  })

  // A file as version 3 saved it, when a jump's chance was one of its rules
  const beforeJumpProbability = () => {
    const file = JSON.parse(serializeFile(createFile(createDemoPatch())))
    return {
      ...file,
      version: 3,
      patch: {
        ...file.patch,
        steps: file.patch.steps.map(
          (
            { jump: { probability, ...jump }, ...step }: StepJSON,
            index: number,
          ) => ({
            ...step,
            jump:
              index === 2
                ? { ...jump, rule: { kind: "chance", pct: 33 }, dest: 0 }
                : jump,
          }),
        ),
      },
    }
  }

  it("reads a jump's chance rule, in a file from before jumps had probabilities, as a probability", () => {
    const result = parseFile(JSON.stringify(beforeJumpProbability()))

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.file.version).toBe(FILE_VERSION)
      expect(result.patch.steps[2].jump).toEqual({
        rule: { kind: "always" },
        probability: 33,
        dest: 0,
        normal: null,
      })
      // the demo's every-other-pass jump keeps its rule, taken every time
      expect(result.patch.steps[1].jump).toMatchObject({
        rule: { kind: "every", n: 2 },
        probability: 100,
      })
    }
  })

  it.each([
    ["__proto__", "sequencer"],
    ["constructor", "sequencer"],
    ["toString", "sequencer"],
    ["__proto__", "voice"],
    ["constructor", "voice"],
    ["toString", "voice"],
  ])("rejects inherited pace %s on the %s", (pace, location) => {
    const file = JSON.parse(serializeFile(createFile(createDefaultPatch())))
    if (location === "sequencer") file.patch.pace = pace
    else file.patch.voices[0].pace = pace
    expect(parseFile(JSON.stringify(file))).toMatchObject({
      ok: false,
      error: expect.stringContaining(
        location === "sequencer" ? "patch.pace" : "patch.voices.0.pace",
      ),
    })
  })

  it.each([
    {
      target: { kind: "voice", voice: 0, setting: "pace" },
      from: { toString: null },
      to: "4th",
    },
    {
      target: { kind: "voice", voice: 0, setting: "pace" },
      from: "32nd",
      to: { toString: null },
    },
    {
      target: { kind: "dot", voice: 0, dot: 0, setting: { toString: null } },
      from: 0,
      to: 1,
    },
    {
      target: { kind: "dot", voice: 0, dot: 0, setting: "__proto__" },
      from: 0,
      to: 1,
    },
    {
      target: { kind: "dot", voice: 0, dot: 0, setting: "constructor" },
      from: 0,
      to: 1,
    },
  ])("returns a parse error for malformed legacy modulation %j", (modulation) => {
    const file = { ...createFile(createDefaultPatch()), version: 11 }
    const patch = { ...file.patch, modulations: [{ cc: 74, ...modulation }] }
    expect(parseFile(JSON.stringify({ ...file, patch }))).toMatchObject({
      ok: false,
      error: expect.stringContaining("patch.modulations.0"),
    })
  })

  describe("in a file from before modulations ran low to high", () => {
    const VOICE_PACE = { kind: "voice", voice: 0, setting: "pace" } as const
    const PROBABILITY = {
      kind: "dot",
      voice: 0,
      dot: 0,
      setting: "probability",
    } as const
    const GATE = { kind: "voice", voice: 0, setting: "gate" } as const
    const points = [
      { time: 0, value: 0 },
      { time: 0.5, value: 40 },
    ]

    const saved = (
      modulations: unknown[],
      envelopes: { cc: number }[],
    ): string => {
      const file = JSON.parse(serializeFile(createFile(createDefaultPatch())))
      file.version = 11
      file.patch.modulations = modulations
      file.patch.steps[0].envelopes = envelopes.map(({ cc }, id) => ({
        id,
        cc,
        channel: 1,
        points,
      }))
      return JSON.stringify(file)
    }

    it("turns a falling Pace over, so each step plays the pace it played", () => {
      const result = parseFile(
        saved(
          [{ target: VOICE_PACE, cc: 3, from: "1bar", to: "16th" }],
          [{ cc: 3 }],
        ),
      )
      if (!result.ok) {
        throw new Error(result.error)
      }
      const [modulation] = result.patch.modulations
      expect(modulation).toMatchObject({ from: "16th", to: "1bar" })
      const turned = result.patch.steps[0].envelopes[0].points
      expect(turned.map(({ value }) => value)).toEqual([127, 87])
      // what the old range played at CC 0 and CC 40, counting down from 1 bar
      expect(modulationValueAt(modulation, turned[0].value)).toBe("1bar")
      expect(modulationValueAt(modulation, turned[1].value)).toBe("4thD")
    })

    it("turns a falling Probability over, and leaves other CCs' envelopes", () => {
      const result = parseFile(
        saved(
          [{ target: PROBABILITY, cc: 9, from: 100, to: 10 }],
          [{ cc: 9 }, { cc: 74 }],
        ),
      )
      if (!result.ok) {
        throw new Error(result.error)
      }
      expect(result.patch.modulations[0]).toMatchObject({ from: 10, to: 100 })
      const [probability, other] = result.patch.steps[0].envelopes
      expect(probability.points[0].value).toBe(127)
      expect(other.points).toEqual(points)
    })

    it("leaves a range that already rises as it was", () => {
      const result = parseFile(
        saved(
          [
            { target: GATE, cc: 14, from: 0.2, to: 0.9 },
            { target: VOICE_PACE, cc: 3, from: "32ndT", to: "16bar" },
          ],
          [{ cc: 14 }, { cc: 3 }],
        ),
      )
      if (!result.ok) {
        throw new Error(result.error)
      }
      expect(result.patch.modulations).toMatchObject([
        { from: 0.2, to: 0.9 },
        { from: "32ndT", to: "16bar" },
      ])
      for (const envelope of result.patch.steps[0].envelopes) {
        expect(envelope.points).toEqual(points)
      }
    })

    it("refuses a modulation of a setting no version knows, not throwing", () => {
      const result = parseFile(
        saved(
          [
            {
              target: { kind: "voice", voice: 0, setting: "nonsense" },
              cc: 3,
              from: 1,
              to: 0,
            },
          ],
          [{ cc: 3 }],
        ),
      )
      expect(result.ok).toBe(false)
    })

    it("doesn't turn a current file's points over", () => {
      const file = JSON.parse(
        saved(
          [{ target: VOICE_PACE, cc: 3, from: "1bar", to: "16th" }],
          [{ cc: 3 }],
        ),
      )
      file.version = FILE_VERSION
      const result = parseFile(JSON.stringify(file))
      if (!result.ok) {
        throw new Error(result.error)
      }
      expect(result.patch.modulations[0]).toMatchObject({
        from: "16th",
        to: "1bar",
      })
      expect(result.patch.steps[0].envelopes[0].points).toEqual(points)
    })
  })

  it("drops modulations of the sequencer's size, direction, loop, scale, tonic, transpose and fit, in a file from before they were set once and left, keeping the others", () => {
    const file = beforeJumpProbability()
    const sequencer = (setting: string, from: unknown, to: unknown) => ({
      target: { kind: "sequencer", setting },
      cc: 20,
      from,
      to,
    })
    const kept = {
      target: { kind: "sequencer", setting: "pace" },
      cc: 21,
      from: "4th",
      to: "16th",
    }
    file.patch.modulations = [
      sequencer("scale", null, { tonic: 7, name: "dorian" }),
      sequencer("tonic", 0, 11),
      sequencer("size", 1, 8),
      sequencer("direction", "fwd", "bwd"),
      sequencer("loop", "recorded", "all"),
      sequencer("transposeAmt", -12, 12),
      sequencer("transposeFit", "up", "down"),
      kept,
      // a voice's own transpose is still driven
      {
        target: { kind: "voice", voice: 0, setting: "transposeAmt" },
        cc: 22,
        from: -12,
        to: 12,
      },
    ]
    const result = parseFile(JSON.stringify(file))
    expect(result.ok && result.patch.modulations.map((m) => m.cc)).toEqual([
      21, 22,
    ])
  })

  it("rejects a modulation of a sequencer setting that is set once and left, in a current file", () => {
    const patch = createDemoPatch()
    patch.modulations = [
      {
        target: { kind: "sequencer", setting: "size" } as never,
        cc: 20,
        from: 1,
        to: 8,
      },
    ]
    expect(parseFile(serializeFile(createFile(patch))).ok).toBe(false)
  })

  it("reads a jump's Last or Not last rule, in a file from before they were dropped, as always", () => {
    const file = beforeJumpProbability()
    file.patch.steps[5].jump = {
      rule: { kind: "notLast" },
      dest: 0,
      normal: null,
    }
    const result = parseFile(JSON.stringify(file))
    expect(result.ok && result.patch.steps[5].jump).toEqual({
      rule: { kind: "always" },
      probability: 100,
      dest: 0,
      normal: null,
    })
  })

  // A file as version 6 saved it, when a voice's Gate was its Length: voice
  // 2's at 30%, and a CC driving voice 1's
  const beforeGate = () => {
    const file = JSON.parse(serializeFile(createFile(createDemoPatch())))
    file.version = 6
    file.patch.voices = file.patch.voices.map(
      ({ gate, ...voice }: VoiceJSON, index: number) => ({
        ...voice,
        length: index === 1 ? 0.3 : gate,
      }),
    )
    file.patch.modulations = [
      {
        target: { kind: "voice", voice: 0, setting: "length" },
        cc: 21,
        from: 0.2,
        to: 0.9,
      },
    ]
    return file
  }

  it("reads a voice's Length, in a file from before it was the Gate, as its Gate", () => {
    const result = parseFile(JSON.stringify(beforeGate()))
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.file.version).toBe(FILE_VERSION)
      expect(result.patch.voices[1].gate).toBe(0.3)
      expect(result.patch.voices[1]).not.toHaveProperty("length")
      expect(result.patch.modulations).toEqual([
        {
          target: { kind: "voice", voice: 0, setting: "gate" },
          cc: 21,
          from: 0.2,
          to: 0.9,
        },
      ])
    }
  })

  it("refuses a voice's Length in a file saved since it became the Gate", () => {
    const file = beforeGate()
    file.version = FILE_VERSION
    expect(parseFile(JSON.stringify(file)).ok).toBe(false)
  })

  it("refuses a chance rule in a file saved since jumps had probabilities", () => {
    const file = beforeJumpProbability()
    file.version = FILE_VERSION
    expect(parseFile(JSON.stringify(file)).ok).toBe(false)
  })

  // A file as version 4 saved it, when a CC could drive a dot's accent and
  // its velocity: voice 1's second dot has both, beside its ratchet, and
  // step 1 has envelopes for all three CCs.
  const beforeDotLevelsFixed = () => {
    const file = JSON.parse(serializeFile(createFile(createDemoPatch())))
    file.version = 4
    file.patch.modulations = [
      {
        target: { kind: "dot", voice: 0, dot: 1, setting: "accent" },
        cc: 20,
        from: "none",
        to: "-",
      },
      {
        target: { kind: "dot", voice: 0, dot: 1, setting: "ratchet" },
        cc: 21,
        from: 1,
        to: 4,
      },
      {
        target: { kind: "dot", voice: 2, dot: 3, setting: "velocity" },
        cc: 22,
        from: 1,
        to: 127,
      },
    ]
    file.patch.steps[0].envelopes = [20, 21, 22].map((cc, id) => ({
      id,
      cc,
      channel: 1,
      points: [{ time: 0, value: 127 }],
    }))
    return file
  }

  it("drops a dot's accent and velocity modulations, in a file from when they had them", () => {
    const result = parseFile(JSON.stringify(beforeDotLevelsFixed()))

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.file.version).toBe(FILE_VERSION)
      expect(result.patch.modulations).toEqual([
        {
          target: { kind: "dot", voice: 0, dot: 1, setting: "ratchet" },
          cc: 21,
          from: 1,
          to: 4,
        },
      ])
      // their envelopes stay, as plain CCs
      expect(result.patch.steps[0].envelopes.map(({ cc }) => cc)).toEqual([
        20, 21, 22,
      ])
      // it plays: voice 1's second dot ratchets four times at the voice's
      // velocity, unaccented, and voice 3's fourth dot at the voice's too
      const engine = new Engine(result.patch)
      engine.start(0)
      const notes = engine
        .render(2.5)
        .events.filter((event) => event.type === "noteOn")
      expect(
        notes
          .filter((note) => note.voice === 0 && note.beat < 0.5)
          .map(({ beat, velocity }) => [beat, velocity]),
      ).toEqual([
        [0, 80],
        [0.25, 80],
        [0.3125, 80],
        [0.375, 80],
        [0.4375, 80],
      ])
      expect(
        notes.find((note) => note.voice === 2 && note.beat === 2.25)?.velocity,
      ).toBe(70)
      // and saves without them
      const saved = parseFile(serializeFile(createFile(result.patch)))
      expect(saved.ok && saved.patch).toEqual(result.patch)
    }
  })

  it.each([
    1, 3,
  ])("drops them too in a version %i file, through every step since", (version) => {
    const file = beforeDotLevelsFixed()
    file.version = version
    const result = parseFile(JSON.stringify(file))
    expect(result.ok && result.file.version).toBe(FILE_VERSION)
    expect(
      result.ok && result.patch.modulations.map(({ target }) => target),
    ).toEqual([{ kind: "dot", voice: 0, dot: 1, setting: "ratchet" }])
  })

  // Voice 2's Preset modulated, and the Euclidean settings of `euclidVoice`.
  const rhythmModulated = (euclidVoice: 1 | 2): PatchJSON => {
    const patch = createDefaultPatch()
    patch.modulations = [
      {
        target: { kind: "voice", voice: 1, setting: "preset" },
        cc: 20,
        from: null,
        to: "tresillo",
      },
      ...(["euclidHits", "euclidLength", "euclidRotate"] as const).map(
        (setting, index) => ({
          target: { kind: "voice" as const, voice: euclidVoice, setting },
          cc: 21 + index,
          from: 1,
          to: 8,
        }),
      ),
    ]
    patch.steps[0].envelopes = [
      { id: 1, cc: 21, channel: 16, points: [{ time: 0, value: 64 }] },
    ]
    return patch
  }

  it("keeps a voice's modulated preset and Euclidean settings through a save and open", () => {
    const patch = rhythmModulated(2)
    const result = parseFile(serializeFile(createFile(patch)))
    expect(result.ok && result.patch.modulations).toEqual(patch.modulations)
  })

  it("keeps custom presets, and a Preset range ending on one's slot, through a save and open", () => {
    let patch = saveCustomPreset(createDefaultPatch(), 2, "Mine")
    patch = {
      ...patch,
      modulations: [
        {
          target: { kind: "voice", voice: 0, setting: "preset" },
          cc: 20,
          from: null,
          to: "custom-1",
        },
      ],
    }
    const result = parseFile(serializeFile(createFile(patch)))
    expect(result.ok && result.patch.customPresets).toEqual(patch.customPresets)
    expect(result.ok && result.patch.modulations).toEqual(patch.modulations)
    // a patch without any saves none
    expect(
      serializeFile(createFile(createDefaultPatch())).includes("customPresets"),
    ).toBe(false)
  })

  it("keeps a song's time signatures through a save and open, in bar order, a bar given twice keeping the first", () => {
    const patch: PatchJSON = {
      ...createDefaultPatch(),
      signatures: [
        { bar: 1, numerator: 7, denominator: 8 },
        { bar: 33, numerator: 3, denominator: 4 },
      ],
    }
    const result = parseFile(serializeFile(createFile(patch)))
    expect(result.ok && result.patch.signatures).toEqual(patch.signatures)

    const file = JSON.parse(serializeFile(createFile(patch)))
    file.patch.signatures = [
      { bar: 33, numerator: 3, denominator: 4 },
      { bar: 1, numerator: 7, denominator: 8 },
      { bar: 33, numerator: 5, denominator: 4 },
    ]
    const reordered = parseFile(JSON.stringify(file))
    expect(reordered.ok && reordered.patch.signatures).toEqual(patch.signatures)
    // a patch all in 4/4 saves none
    expect(
      serializeFile(createFile(createDefaultPatch())).includes("signatures"),
    ).toBe(false)
  })

  it("keeps voice scales from version 13 and saves signatures beyond its readers", () => {
    const patch = createDefaultPatch()
    const scale = {
      tonic: 1,
      name: "custom",
      steps: [0, 4, 7],
      fit: "up" as const,
    }
    patch.voices[0].scale = scale
    const signatures = [{ bar: 2, numerator: 3, denominator: 4 }]
    const file = createFile({ ...patch, signatures })
    expect(file.version).toBeGreaterThan(13)
    const result = parseFile(serializeFile({ ...file, version: 13 }))
    expect(result.ok && result.patch.voices[0].scale).toEqual(scale)
    expect(result.ok && result.patch.signatures).toEqual(signatures)
  })

  it("opens a version-12 file holding time signatures from early plug-in builds", () => {
    const signatures = [{ bar: 2, numerator: 3, denominator: 4 }]
    const file = JSON.parse(
      serializeFile(createFile({ ...createDefaultPatch(), signatures })),
    )
    file.version = 12
    const result = parseFile(JSON.stringify(file))
    expect(result.ok && result.patch.signatures).toEqual(signatures)
    expect(result.ok && result.file.version).toBe(FILE_VERSION)
  })

  it("refuses a time signature with a denominator that isn't a power of two", () => {
    const file = JSON.parse(serializeFile(createFile(createDefaultPatch())))
    file.patch.signatures = [{ bar: 1, numerator: 7, denominator: 6 }]
    expect(parseFile(JSON.stringify(file))).toEqual({
      ok: false,
      error: expect.stringMatching(/^patch\.signatures\.0\.denominator: /),
    })
  })

  it("drops a voice's Euclidean modulations beside its Preset's from a file saved before they excluded each other", () => {
    const file = createFile(rhythmModulated(1))
    file.version = 8
    const result = parseFile(JSON.stringify(file))
    expect(result.ok && result.patch.modulations.map(({ cc }) => cc)).toEqual([
      20,
    ])
    // their envelopes stay, as plain CCs
    expect(result.ok && result.patch.steps[0].envelopes).toHaveLength(1)
  })

  it("refuses a dot's accent or velocity modulation in a file saved since they were dropped", () => {
    const file = beforeDotLevelsFixed()
    file.version = FILE_VERSION
    // named where it is, as any setting a modulation can't drive is
    expect(parseFile(JSON.stringify(file))).toEqual({
      ok: false,
      error: expect.stringMatching(
        /^patch\.modulations\.0\.target\.setting: Expected one of "articulation", "ratchet"/,
      ),
    })
  })

  // A file as version 5 saved it, when a dot's hold or tie joined it to the
  // dot before: voice 1, four dots long, ties its first dot in from its
  // last and holds its third, its fifth, past the length, has a tie of its
  // own, and a CC drives its first dot's articulation.
  const beforeJoinsAhead = () => {
    const file = JSON.parse(serializeFile(createFile(createDefaultPatch())))
    file.version = 5
    const voice = file.patch.voices[0]
    voice.patternLength = 4
    voice.pattern[0].articulation = "tie"
    voice.pattern[2].articulation = "hold"
    voice.pattern[4].articulation = "tie"
    file.patch.modulations = [
      {
        target: { kind: "dot", voice: 0, dot: 0, setting: "articulation" },
        cc: 20,
        from: "none",
        to: "tie",
      },
      {
        target: { kind: "dot", voice: 0, dot: 2, setting: "ratchet" },
        cc: 21,
        from: 1,
        to: 4,
      },
    ]
    return file
  }

  const articulations = (patch: PatchJSON) =>
    patch.voices[0].pattern.slice(0, 6).map((dot) => dot.articulation)

  it("moves each hold and tie back a dot, in a file from when they joined the dot before", () => {
    const result = parseFile(JSON.stringify(beforeJoinsAhead()))

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.file.version).toBe(FILE_VERSION)
      // the first dot's tie comes round to the last; the one past the
      // length would land there too, so it keeps its own place
      expect(articulations(result.patch)).toEqual([
        "none",
        "hold",
        "none",
        "tie",
        "tie",
        "none",
      ])
      // the first dot's articulation modulation goes with it; others stay
      expect(result.patch.modulations.map(({ target }) => target)).toEqual([
        { kind: "dot", voice: 0, dot: 3, setting: "articulation" },
        { kind: "dot", voice: 0, dot: 2, setting: "ratchet" },
      ])
    }
  })

  it("keeps a hold past the length off the last dot, which the first's has", () => {
    // the first dot has none, so its place on the last dot stays empty
    const file = beforeJoinsAhead()
    file.patch.modulations = []
    const voice = file.patch.voices[0]
    voice.pattern[0].articulation = "none"
    voice.pattern[4].articulation = "hold"
    voice.pattern[5].articulation = "tie"
    const result = parseFile(JSON.stringify(file))
    expect(result.ok && articulations(result.patch)).toEqual([
      "none",
      "hold",
      "none",
      "none",
      "hold",
      "tie",
    ])
  })

  it("leaves holds and ties where they are in a file saved since", () => {
    const file = beforeJoinsAhead()
    file.version = FILE_VERSION
    const result = parseFile(JSON.stringify(file))
    expect(result.ok && articulations(result.patch)).toEqual([
      "tie",
      "none",
      "hold",
      "none",
      "tie",
      "none",
    ])
  })

  // A file as version 2 saved it, when Transpose was Shift and a voice's
  // transpose its Offset, with the settings under the names they had.
  const beforeTranspose = () => {
    const file = JSON.parse(serializeFile(createFile(createDemoPatch())))
    const { transposeAmt, transposeFit, ...patch } = file.patch
    return {
      ...file,
      version: 2,
      patch: {
        ...patch,
        shiftAmt: -5,
        shiftFit: "down",
        voices: patch.voices.map(
          (
            { transposeAmt, transposeFit, ...voice }: VoiceJSON,
            index: number,
          ) => ({ ...voice, offset: index * 5 - 7, offsetFit: "exclude" }),
        ),
        modulations: [
          {
            target: { kind: "sequencer", setting: "shiftAmt" },
            cc: 20,
            from: -12,
            to: 12,
          },
          {
            target: { kind: "sequencer", setting: "shiftFit" },
            cc: 21,
            from: "up",
            to: "down",
          },
          {
            target: { kind: "action", setting: "shift" },
            cc: 22,
            from: false,
            to: true,
          },
          {
            target: { kind: "voice", voice: 1, setting: "offset" },
            cc: 23,
            from: -12,
            to: 12,
          },
          {
            target: { kind: "voice", voice: 2, setting: "offsetFit" },
            cc: 24,
            from: "up",
            to: "down",
          },
        ],
      },
    }
  }

  it("reads Shift's settings and the voices' Offsets, in a file from before they were Transpose, as Transpose's", () => {
    const result = parseFile(JSON.stringify(beforeTranspose()))

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.file.version).toBe(FILE_VERSION)
      expect(result.patch).toMatchObject({
        transposeAmt: -5,
        transposeFit: "down",
      })
      expect(
        result.patch.voices.map(({ transposeAmt, transposeFit }) => [
          transposeAmt,
          transposeFit,
        ]),
      ).toEqual([
        [-7, "exclude"],
        [-2, "exclude"],
        [3, "exclude"],
        [8, "exclude"],
      ])
      // the sequencer's own, no longer driven, are dropped
      expect(result.patch.modulations.map(({ target }) => target)).toEqual([
        { kind: "action", setting: "transpose" },
        { kind: "voice", voice: 1, setting: "transposeAmt" },
        { kind: "voice", voice: 2, setting: "transposeFit" },
      ])
    }
  })

  it("fits every transpose up in a file from before they had fits", () => {
    const file = beforeTranspose()
    delete file.patch.shiftFit
    for (const voice of file.patch.voices) {
      delete voice.offsetFit
    }
    file.patch.modulations = []
    const result = parseFile(JSON.stringify(file))

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.patch.transposeFit).toBe("up")
      expect(result.patch.voices.map((voice) => voice.transposeFit)).toEqual([
        "up",
        "up",
        "up",
        "up",
      ])
    }
  })

  it("keeps Shift's and Offset's old names free in a file from since, for settings of their own", () => {
    const file = JSON.parse(serializeFile(createFile(createDemoPatch())))
    file.patch.shiftAmt = 3
    file.patch.voices[1].offset = 3
    const result = parseFile(JSON.stringify(file))

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.patch.transposeAmt).toBe(createDemoPatch().transposeAmt)
      expect(result.patch.voices[1].transposeAmt).toBe(-12)
    }
  })

  it("opens a file of CC events as one-point envelopes", () => {
    const patch = createDemoPatch()
    const text = serializeFile(createFile(patch))
    const older = JSON.parse(text)
    for (const step of older.patch.steps) {
      delete step.envelopes
      step.ccs = []
    }
    older.patch.steps[0].ccs = [
      { id: 1, cc: 74, value: 100, channel: 3 },
      // written when a CC could follow a voice's channel
      { id: 2, cc: 71, value: 5, channel: "voice", output: 2 },
    ]
    const result = parseFile(JSON.stringify(older))

    expect(result.ok).toBe(true)
    if (result.ok) {
      // a point at the step's start sends just what the CC event did
      expect(result.patch.steps[0].envelopes).toEqual([
        { id: 1, cc: 74, channel: 3, points: [{ time: 0, value: 100 }] },
        { id: 2, cc: 71, channel: 1, points: [{ time: 0, value: 5 }] },
      ])
      expect(result.patch.steps[1].envelopes).toEqual([])
      expect(result.patch.steps[0]).not.toHaveProperty("ccs")
    }
  })

  it("puts an envelope's points in time order, keeping jumps as they were", () => {
    const file = JSON.parse(serializeFile(createFile(createDefaultPatch())))
    file.patch.steps[0].envelopes = [
      {
        id: 1,
        cc: 1,
        channel: 1,
        points: [
          { time: 0.5, value: 1 },
          { time: 0.25, value: 2 },
          { time: 0.5, value: 3 },
        ],
      },
    ]
    const result = parseFile(JSON.stringify(file))

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.patch.steps[0].envelopes[0].points).toEqual([
        { time: 0.25, value: 2 },
        { time: 0.5, value: 1 },
        { time: 0.5, value: 3 },
      ])
    }
  })

  it("refuses an envelope point no step could reach", () => {
    const file = JSON.parse(serializeFile(createFile(createDefaultPatch())))
    // beats from the step's start: past sixteen bars, no pace gets there
    file.patch.steps[3].envelopes = [
      { id: 1, cc: 1, channel: 1, points: [{ time: 65, value: 1 }] },
    ]
    const result = parseFile(JSON.stringify(file))

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error).toMatch(
        /^patch\.steps\.3\.envelopes\.0\.points\.0\.time/,
      )
    }
  })

  it("keeps an envelope point past its step, for a longer pace", () => {
    const patch = createDefaultPatch()
    const text = serializeFile(createFile(patch))
    const file = JSON.parse(text)
    file.patch.steps[3].envelopes = [
      { id: 1, cc: 1, channel: 1, points: [{ time: 6, value: 1 }] },
    ]
    const result = parseFile(JSON.stringify(file))
    expect(result.ok).toBe(true)
  })

  it("reads Hang and Bump, as they were, as Hold and Sync", () => {
    const file = JSON.parse(serializeFile(createFile(createDefaultPatch())))
    file.patch.modulations = [
      {
        target: { kind: "action", setting: "hang" },
        cc: 3,
        from: false,
        to: true,
      },
      {
        target: { kind: "action", setting: "bump", voice: 2 },
        cc: 4,
        from: false,
        to: true,
      },
    ]
    const result = parseFile(JSON.stringify(file))

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.patch.modulations.map(({ target }) => target)).toEqual([
        { kind: "action", setting: "hold" },
        { kind: "action", setting: "sync", voice: 2 },
      ])
    }
  })

  it("reads envelope times written as fractions of the step as beats", () => {
    // a version 1 file, when a point's time ran 0 to 1 across the step
    const patch = { ...createDefaultPatch(), pace: "2nd" as const }
    const file = JSON.parse(serializeFile(createFile(patch)))
    file.version = 1
    file.patch.steps[0].envelopes = [
      {
        id: 1,
        cc: 74,
        channel: 1,
        points: [
          { time: 0, value: 0 },
          { time: 0.25, value: 64 },
          { time: 1, value: 127 },
        ],
      },
    ]
    const result = parseFile(JSON.stringify(file))

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.file.version).toBe(FILE_VERSION)
      // two beats a step: the same points, at the same moments
      expect(result.patch.steps[0].envelopes[0].points).toEqual([
        { time: 0, value: 0 },
        { time: 0.5, value: 64 },
        { time: 2, value: 127 },
      ])
    }
  })

  it("leaves beats alone in a file that already has them", () => {
    const patch = { ...createDefaultPatch(), pace: "2nd" as const }
    patch.steps[0].envelopes = [
      { id: 1, cc: 74, channel: 1, points: [{ time: 1.5, value: 9 }] },
    ]
    const result = parseFile(serializeFile(createFile(patch)))
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.patch.steps[0].envelopes[0].points).toEqual([
        { time: 1.5, value: 9 },
      ])
    }
  })

  it("writes pretty JSON ending in a newline", () => {
    const text = serializeFile(createFile(createDefaultPatch()))
    expect(text.startsWith("{\n")).toBe(true)
    expect(text.endsWith("\n")).toBe(true)
  })

  it("refuses files that aren't ours", () => {
    expect(parseFile("not json")).toMatchObject({ ok: false })
    expect(parseFile('{"format":"other","version":1}')).toMatchObject({
      ok: false,
    })

    const wrongPatch = parseFile(
      JSON.stringify({ format: "midiseq", version: 1, patch: { tempo: 120 } }),
    )
    expect(wrongPatch.ok).toBe(false)
  })

  it("refuses a file from a newer version", () => {
    const text = serializeFile({
      ...createFile(createDefaultPatch()),
      version: 99,
    })
    const result = parseFile(text)

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error).toMatch(/newer version/)
    }
  })

  it("says where a bad file went wrong", () => {
    const file = createFile(createDefaultPatch())
    const broken = JSON.parse(serializeFile(file))
    broken.patch.tempo = 5000
    const result = parseFile(JSON.stringify(broken))

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error).toMatch(/patch.tempo/)
    }
  })

  // Last, so it sees every file the tests above opened (see the corpus note
  // at the top). One case per line: generated, never hand-edited.
  it("hands every file it opened, and what it made of each, to the native port", () => {
    const fixture = new URL("./fixtures/native-files-v1.json", import.meta.url)
    // What parseFile made of a file is written as what it changed in the
    // file's patch, not a second copy of it: `changes`, [path, value] pairs
    // (a path is object keys and array indexes), then `removed`, the paths
    // it dropped. A copy made two thirds of the file (1.2 MB). tests.rs
    // applies both to the file's patch to get parseFile's.
    type Path = (string | number)[]
    const diff = (
      from: unknown,
      to: unknown,
      path: Path,
      out: { changes: [Path, unknown][]; removed: Path[] },
    ) => {
      if (JSON.stringify(sorted(from)) === JSON.stringify(sorted(to))) return
      const isObject = (v: unknown): v is Record<string, unknown> =>
        typeof v === "object" && v !== null && !Array.isArray(v)
      if (
        Array.isArray(from) &&
        Array.isArray(to) &&
        from.length === to.length
      ) {
        from.forEach((item, index) =>
          diff(item, to[index], [...path, index], out),
        )
      } else if (isObject(from) && isObject(to)) {
        for (const key of new Set([...Object.keys(from), ...Object.keys(to)])) {
          // a key holding undefined is one JSON doesn't write
          if (!Object.hasOwn(to, key) || to[key] === undefined)
            out.removed.push([...path, key])
          else diff(from[key], to[key], [...path, key], out)
        }
      } else {
        out.changes.push([path, to])
      }
    }
    const cases = [...corpus].map(([text, result]) => {
      if (!result.ok)
        return JSON.stringify({ text, ok: false, error: result.error })
      const saved = JSON.parse(text)
      const out = { changes: [] as [Path, unknown][], removed: [] as Path[] }
      diff(saved.patch, result.patch, [], out)
      return JSON.stringify({
        text,
        ok: true,
        savedVersion: saved.version,
        ...out,
      })
    })
    const json = `{"version":1,"fileVersion":${FILE_VERSION},"cases":[\n${cases.join(",\n")}\n]}\n`
    if (process.env.UPDATE_NATIVE_FILES) writeFileSync(fixture, json)
    expect(readFileSync(fixture, "utf8")).toBe(json)
  })
})
