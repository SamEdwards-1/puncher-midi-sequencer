// The plug-in host-path parity fixture (#431). TypeScript (the differential
// oracle) and the WASM build play representative patches covering the
// feature inventory (plugin/qualification/feature-inventory.md); both must
// produce fixtures/native-host-parity-v1.json, which plugin/tests/
// HostParityTest.cpp replays through the plug-in's real process-thread path
// (EngineRunner + HostTransport, a simulated host at several sample rates,
// block sizes and tempos, with loops, seeks and host automation) and compares
// sample by sample. So one checked-in file ties TS, WASM and the plug-in's
// MIDI output to the same events. native-events-v1.json (#423/#438) stays the
// C ABI's fixture; this one is the full plug-in path's.
//
// Format (one case per line, generated, never hand-edited):
//   case = { name, covers: [inventory ids], seed, accentAmount, message
//            (base64 MSQB runtimePatch, what the editor hands native),
//            scenarios: { plainEnd, loop: [start, end], seek: [at, to, end] },
//            runs: [run] }
//   run  = { start, through, changes: [[beat, paramId, plain]], events }
//   event = [beat, status, data1, data2, x]: x is the voice (0-3) for a
//           note, the CC source for a CC (0 step, 1 modulation, 2 mod out)
// `events` are the run's MIDI-relevant events (notes and CCs; programs and
// playhead events dropped: the plug-in never sends programs), encoded with
// the browser's own byte encoders (midi/messages.ts), with no dedupe and no
// filtering: HostParityTest applies the plug-in's documented output rules
// (AllOutDedupe ownership, modulation CCs off unless sent) to them. A run
// starts a fresh engine from the seed at `start` and renders through
// `through`; each change is a host parameter point (plugin/HostParams.h id,
// plain value) applied at its beat, placed in a gap between events so no
// event's side of the change depends on sub-sample rounding.
//
// After an intended engine change, rewrite it with
//   UPDATE_HOST_PARITY_FIXTURE=1 pnpm --dir packages/core exec vitest run src/wasm/hostParityFixture.test.ts
// and commit the JSON with the change. Its path is read by plugin/
// CMakeLists.txt (HostParityTest's argument), so moving it breaks CTest.
import { readFileSync, writeFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { type BinaryCommand, encodeBinaryMessage } from "../binary"
import { Engine, type EngineLike, renderThrough } from "../engine/Engine"
import type { EngineEvent } from "../engine/events"
import { createDefaultStep } from "../entities/defaults"
import { createDemoPatch } from "../entities/demoPatch"
import {
  PATTERN_CONDITIONS,
  type PatchJSON,
  type Probability,
} from "../entities/types"
import { controlChangeBytes, noteOffBytes, noteOnBytes } from "../midi/messages"
import { enginePatch } from "./enginePatch"
import { denseFixture, parityFixtures } from "./parityFixtures"
import { WasmRuntime } from "./WasmRuntime"

const fixture = new URL(
  "./fixtures/native-host-parity-v1.json",
  import.meta.url,
)

// The plug-in's fresh-instance seed and accent (EngineRunner::kSeed, the
// LiveControls default): a host-path run must start where a new instance does.
const SEED = 1
const ACCENT = 20
// One restored-seed case proves the seed a restore carries (SubmitRestore).
const RESTORED_SEED = 0x9e37_79b9

type Scenarios = {
  plainEnd: number
  loop: [number, number]
  seek: [number, number, number]
}
const DEFAULT_SCENARIOS: Scenarios = {
  plainEnd: 6,
  loop: [1, 2.5],
  seek: [2.3, 4.7, 6],
}
// Beats are stored rounded to this many decimals (every double's 17 digits
// would add ~0.5 MB). At the slowest tempo HostParityTest plays (70 BPM at
// 96 kHz, ~82,000 samples a beat) 5e-10 beats is under 1e-4 sample, which
// HostParityTest's kRoundingSamples absorbs. At 7 digits some events within
// 0.01 sample of a sample edge flipped to the neighbouring sample.
const BEAT_DIGITS = 9
// A run renders this far past the last beat any host scenario can reach:
// a host stops at the first block start at or past the end, and the
// longest block in HostParityTest's matrix is well under 0.5 beats.
const MARGIN = 0.5

// HostParams.h ids (the action bits equal MIDISEQ_ACTION_*)
const HOLD = 0
const SYNC = 1
const FLIP = 2
const TRANSPOSE = 3
const ACCENT_PARAM = 9
const ACTION_NAMES = ["hold", "sync", "flip", "transpose"] as const

// === Inventory patches ======================================================
// Beyond parityFixtures (every direction, voice rule, pace and modulation
// target over the dense patch): what the feature inventory names that those
// leave at one value. Each lists the inventory ids it covers.

const NAMED_MAJOR = [0, 2, 4, 5, 7, 9, 11]

const inventoryPatches = (): {
  name: string
  covers: string[]
  patch: PatchJSON
  scenarios?: Scenarios
  seed?: number
}[] => {
  const scaleUp = denseFixture()
  scaleUp.scale = { tonic: 0, name: "major", steps: NAMED_MAJOR, fit: "up" }
  scaleUp.voices.forEach((v, i) => {
    v.transposeAmt = [0, 7, -5, 12][i]
    v.transposeFit = (["up", "down", "exclude", "ignore"] as const)[i]
  })

  const scaleExclude = denseFixture()
  scaleExclude.scale = {
    tonic: 9,
    name: "minorPentatonic",
    steps: [0, 3, 5, 7, 10],
    fit: "exclude",
  }
  scaleExclude.transposeAmt = 5

  const conditions = denseFixture()
  conditions.size = 8
  const levels: Probability[] = [100, 90, 75, 67, 50, 33, 25, 10]
  // Five dots at 32nd triplets: a pattern pass every 5/12 beat, so the run's
  // 6 beats play 14 passes and every cycle (up to 8:8 and 7x) comes round.
  // At the dense patch's paces and 16 dots a voice played 2 passes at most,
  // and the cycle conditions never fired.
  conditions.voices.forEach((v, i) => {
    v.pace = "32ndT"
    v.patternLength = 5
    v.pattern.forEach((dot, d) => {
      dot.on = true
      dot.condition =
        PATTERN_CONDITIONS[(d + i * 5) % PATTERN_CONDITIONS.length]
      dot.probability = levels[(d + i) % levels.length]
      dot.ratchet = 1
      dot.articulation = "none"
    })
  })

  const jumps = denseFixture()
  jumps.size = 12
  jumps.loop = { mode: "all", end: 11 }
  jumps.steps.forEach((step) => {
    step.state = "normal"
    step.jump = {
      dest: null,
      normal: null,
      probability: 100,
      rule: { kind: "always" },
    }
  })
  jumps.steps[0].jump = {
    dest: 5,
    normal: null,
    probability: 100,
    rule: { kind: "always" },
  }
  jumps.steps[5].jump = {
    dest: 2,
    normal: 9,
    probability: 50,
    rule: { kind: "every", n: 3 },
  }
  jumps.steps[9].jump = {
    dest: 0,
    normal: null,
    probability: 75,
    rule: { kind: "times", n: 3 },
  }

  const loopCustom = denseFixture()
  loopCustom.size = 12
  loopCustom.loop = { mode: "custom", end: 4 }
  loopCustom.steps.forEach((step, i) => {
    step.state = (["normal", "rest", "normal", "skip"] as const)[i % 4]
  })

  const chords = denseFixture()
  chords.maxNotesPerStep = 4
  chords.syncVoices = true
  chords.steps.forEach((step, i) => {
    step.notes = [48 + i, 55 + i, 60 + i, 64 + i]
  })
  chords.voices.forEach((v, i) => {
    v.gate = [0.1, 0.5, 0.75, 1][i]
    v.channel = [1, 2, 10, 16][i]
    v.velocity = [1, 64, 100, 127][i]
  })

  const modOuts = denseFixture()
  const sources = [
    "seqX",
    "seqY",
    "phase",
    "actionOr",
    "voice1Random",
    "voice2Random",
    "voice3Random",
    "voice4Random",
  ] as const
  modOuts.modOuts.forEach((m, i) => {
    m.source = sources[i]
    m.enabled = true
    m.cc = 30 + i
    m.min = i * 10
    m.max = 127 - i * 5
    m.smoothing = i % 2 === 0 ? 0 : 0.5
  })

  // The densest patch the editor can make without envelope floods: 64 steps,
  // four voices of sixteen ratchet-4 dots at the fastest pace, four notes a
  // step, four ramped envelopes a step and every mod output on. It is also
  // the budget run's "maximum" patch (plugin/qualification/budgets.md).
  const maximum = denseFixture()
  maximum.size = 64
  maximum.loop = { mode: "all", end: 63 }
  maximum.pace = "16th"
  maximum.maxNotesPerStep = 4
  maximum.voices.forEach((v, i) => {
    v.enabled = true
    v.pace = "32ndT"
    v.patternLength = 16
    v.channel = i + 1
    v.pattern.forEach((dot, d) => {
      dot.on = true
      dot.ratchet = 4
      dot.probability = 100
      dot.condition = "always"
      dot.articulation = (["none", "hold", "tie", "none"] as const)[d % 4]
    })
  })
  maximum.steps.forEach((step, s) => {
    step.state = "normal"
    step.notes = [40 + (s % 24), 47 + (s % 24), 52 + (s % 24), 59 + (s % 24)]
    step.jump = {
      dest: null,
      normal: null,
      probability: 100,
      rule: { kind: "always" },
    }
    step.envelopes = [0, 1, 2, 3].map((k) => ({
      id: k + 1,
      cc: 40 + k,
      channel: k + 1,
      points: Array.from({ length: 4 }, (_, p) => ({
        time: p / 16,
        value: (p * 17 + k * 31 + s) % 128,
      })),
    }))
  })
  maximum.modOuts.forEach((m) => {
    m.enabled = true
  })

  return [
    {
      name: "inventory scale major fit up, per-voice transpose and fit",
      covers: ["scales", "transpose"],
      patch: scaleUp,
    },
    {
      name: "inventory scale exclude with sequencer transpose",
      covers: ["scales", "transpose"],
      patch: scaleExclude,
    },
    {
      name: "inventory every condition and probability",
      covers: ["conditions", "probability"],
      patch: conditions,
    },
    {
      name: "inventory jump rules always, every and times",
      covers: ["jumps"],
      patch: jumps,
    },
    {
      name: "inventory custom loop with rest and skip steps",
      covers: ["loop", "step-states"],
      patch: loopCustom,
    },
    {
      name: "inventory four-note chords, synced voices, gates, channels, velocities",
      covers: ["step-notes", "sync-voices", "gate", "channels", "velocity"],
      patch: chords,
    },
    {
      name: "inventory mod outputs from every source",
      covers: ["mod-outs"],
      patch: modOuts,
    },
    {
      name: "inventory random+ direction from a restored seed",
      covers: ["seed", "direction"],
      patch: (() => {
        const p = denseFixture()
        p.direction = "random+"
        return p
      })(),
      seed: RESTORED_SEED,
    },
    {
      name: "maximum",
      covers: ["budget-maximum", "ratchets", "ties", "envelopes", "mod-outs"],
      patch: maximum,
      scenarios: { plainEnd: 4, loop: [1, 2], seek: [1.3, 2.7, 4] },
    },
  ]
}

// What each parityFixtures case covers, by its name's prefix.
const coversFor = (name: string): string[] => {
  if (name === "demo") return ["patterns", "paces", "envelopes", "voice-rules"]
  if (name.startsWith("ties"))
    return [
      "ties",
      "ratchets",
      "probability",
      "conditions",
      "envelopes",
      "jumps",
      "scales",
      "mod-outs",
      "step-states",
    ]
  if (name.startsWith("direction")) return ["direction"]
  if (name.startsWith("voice rule")) return ["voice-rules"]
  if (name.startsWith("pace")) return ["paces"]
  // bar paces across changes of time signature (#457)
  if (name.startsWith("time signatures")) return ["paces"]
  if (name.startsWith("modulation action")) return ["modulation", "actions"]
  if (name.includes("preset") || name.includes("euclid"))
    return ["modulation", "rhythm-presets"]
  return ["modulation"]
}

// The parityFixtures cases the host path replays. Every value of every
// direction, rule, pace and modulation target is already held TS == WASM by
// WasmEngine.test.ts (and the native build is the same crate); the host path
// adds sample placement, ownership, filtering and discontinuities, so it
// takes a representative of each family, chosen for what differs most
// between engines: the random number stream (random directions and rules),
// stateful cursors, the fastest and odd paces, and every action. All of them
// would make the file ~5 MB, mostly repeated engine messages.
const HOST_CASES = [
  "demo",
  "ties, duplicate times and CCs",
  "direction fwdbwd",
  "direction random",
  "voice rule random",
  "voice rule shuffle",
  "voice rule walk",
  "pace 32ndT",
  "pace 8thD",
  "pace 1bar",
  "modulation voice.pace",
  "modulation voice.gate",
  "modulation voice.program",
  "modulation voice.euclidHits",
  "modulation sequencer.maxNotesPerStep",
  "modulation dot.ratchet",
  "modulation dot.condition",
  "modulation action.hold",
  "modulation action.flip",
  "modulation action.transpose",
  "modulation action.sync",
  "time signatures and bar paces",
]

/**
 * `patch` with the steps the sequence can never reach (index >= size, no
 * jump there) emptied, so the file carries ~7 steps of envelopes, not 64.
 * The test checks the trimmed patch plays exactly what the original plays.
 */
const trim = (patch: PatchJSON): PatchJSON => {
  const trimmed = structuredClone(patch)
  const reachable = new Set<number>()
  const visit = (i: number) => {
    if (reachable.has(i)) return
    reachable.add(i)
    const { dest, normal } = trimmed.steps[i].jump
    if (dest !== null) visit(dest)
    if (normal !== null) visit(normal)
  }
  for (let i = 0; i < trimmed.size; i++) visit(i)
  trimmed.steps = trimmed.steps.map((step, i) =>
    reachable.has(i) ? step : createDefaultStep(),
  )
  return trimmed
}

// === Playing ================================================================

type Wire = [number, number, number, number, number]

const round = (beat: number) => Number(beat.toFixed(BEAT_DIGITS))

const CC_SOURCE = { step: 0, modulation: 1, mod: 2 } as const

/** The browser's bytes for one event, or null for what never goes out. */
const wire = (e: EngineEvent): Wire | null => {
  switch (e.type) {
    case "noteOn": {
      const [s, d1, d2] = noteOnBytes(e.channel, e.note, e.velocity)
      return [round(e.beat), s, d1, d2, e.voice]
    }
    case "noteOff": {
      const [s, d1, d2] = noteOffBytes(e.channel, e.note)
      return [round(e.beat), s, d1, d2, e.voice]
    }
    case "cc": {
      const [s, d1, d2] = controlChangeBytes(e.channel, e.cc, e.value)
      return [round(e.beat), s, d1, d2, CC_SOURCE[e.source]]
    }
    default:
      return null
  }
}

type Change = [number, number, number]

const apply = (engine: EngineLike, [, id, plain]: Change) => {
  if (id === ACCENT_PARAM) engine.accentAmount = plain
  else engine.setActions({ [ACTION_NAMES[id]]: plain === 1 })
}

/**
 * A run: a fresh engine from the seed, started at `start`, rendered through
 * `through`, each change applied at its beat. Every event the engine makes,
 * playhead ones included (the gap search below needs them).
 */
const play = (
  make: () => EngineLike,
  start: number,
  through: number,
  changes: Change[],
) => {
  const engine = make()
  try {
    engine.start(start)
    const events: EngineEvent[] = []
    for (const change of changes) {
      events.push(...renderThrough(engine, change[0]))
      apply(engine, change)
    }
    events.push(...renderThrough(engine, through))
    return events
  } finally {
    engine.dispose?.()
  }
}

/**
 * Host parameter changes at the middle of the widest gap between events
 * within half a beat of each target, found on the TypeScript engine with the
 * earlier changes applied, so the plug-in applying one a sample later (its
 * host point lands on a sample) sees no event change sides.
 */
const placeChanges = (
  make: () => EngineLike,
  targets: [number, number, number][],
): Change[] => {
  const changes: Change[] = []
  for (const [target, id, plain] of targets) {
    const beats = play(make, 0, target + 0.5, changes)
      .map((e) => e.beat)
      .filter((b) => b > target - 0.5)
    const edges = [target - 0.5, ...beats, target + 0.5]
    let best = { width: 0, at: target }
    for (let i = 1; i < edges.length; i++) {
      const width = edges[i] - edges[i - 1]
      if (width > best.width)
        best = { width, at: (edges[i] + edges[i - 1]) / 2 }
    }
    // 0.01 beats is over 200 samples at 96 kHz and 180 BPM
    expect(best.width, `a gap near beat ${target}`).toBeGreaterThan(0.01)
    changes.push([best.at, id, plain])
  }
  return changes
}

// Host automation across the actions and the accent (HostParams.h): what a
// DAW's lanes send, played against the same calls on the engine.
const AUTOMATION: [number, number, number][] = [
  [2, HOLD, 1],
  [4, FLIP, 1],
  [6, TRANSPOSE, 1],
  [7, ACCENT_PARAM, 44],
  [9, HOLD, 0],
  [10, SYNC, 1],
  [12, FLIP, 0],
  [13, TRANSPOSE, 0],
  [14, SYNC, 0],
]

const message = (records: BinaryCommand[]) =>
  Buffer.from(
    encodeBinaryMessage(
      {
        kind: "commands",
        sequence: 1,
        revision: 0,
        run: 0,
        job: null,
        engine: null,
        records,
      },
      { receiver: "wasm" },
    ),
  ).toString("base64")

describe("plug-in host-path parity fixture", () => {
  it("TypeScript and WASM both produce the checked-in host-path events the plug-in replays", async () => {
    const wasm = new WasmRuntime(
      (
        await WebAssembly.instantiate(
          readFileSync(new URL("./engine.wasm", import.meta.url)),
        )
      ).instance,
    )
    const cases = [
      ...parityFixtures()
        .filter(({ name }) => HOST_CASES.includes(name))
        .map(({ name, patch }) => ({
          name,
          covers: coversFor(name),
          patch,
          scenarios: undefined as Scenarios | undefined,
          seed: undefined as number | undefined,
          automation: false,
        })),
      ...inventoryPatches().map((c) => ({ ...c, automation: false })),
      ...[
        { name: "demo", patch: createDemoPatch() },
        { name: "dense", patch: denseFixture() },
      ].map(({ name, patch }) => ({
        name: `host automation over the ${name} patch`,
        covers: ["actions", "accent", "host-parameters"],
        patch,
        // past the last AUTOMATION point (beat 14)
        scenarios: { ...DEFAULT_SCENARIOS, plainEnd: 15 } as
          | Scenarios
          | undefined,
        seed: undefined as number | undefined,
        automation: true,
      })),
    ]
    expect(
      cases
        .filter((c) => HOST_CASES.includes(c.name))
        .map((c) => c.name)
        .sort(),
    ).toEqual([...HOST_CASES].sort())
    let fractional = 0
    const lines = cases.map((c) => {
      const scenarios = c.scenarios ?? DEFAULT_SCENARIOS
      const seed = c.seed ?? SEED
      const options = { seed, accentAmount: ACCENT }
      const patch = trim(c.patch)
      const original = () => new Engine(c.patch, options)
      const ts = () => new Engine(patch, options)
      const rust = () => wasm.createEngine(patch, options)
      const changes = c.automation ? placeChanges(ts, AUTOMATION) : []
      const starts: [number, number, Change[]][] = [
        [0, scenarios.plainEnd + MARGIN, changes],
      ]
      if (!c.automation) {
        starts.push([scenarios.loop[0], scenarios.loop[1] + MARGIN, []])
        starts.push([scenarios.seek[1], scenarios.seek[2] + MARGIN, []])
      }
      const runs = starts.map(([start, through, runChanges]) => {
        const events = play(ts, start, through, runChanges)
        expect(
          play(rust, start, through, runChanges),
          `${c.name} from ${start}: WASM`,
        ).toEqual(events)
        expect(
          play(original, start, through, runChanges),
          `${c.name}: trimming`,
        ).toEqual(events)
        for (const e of events) {
          if (e.type === "noteOn" && !Number.isInteger(e.velocity)) fractional++
          if (e.type === "cc" && !Number.isInteger(e.value)) fractional++
        }
        return {
          start,
          through,
          changes: runChanges,
          events: events.map(wire).filter((w): w is Wire => w !== null),
        }
      })
      return JSON.stringify({
        name: c.name,
        covers: c.covers,
        seed,
        accentAmount: ACCENT,
        message: message([{ kind: "runtimePatch", patch: enginePatch(patch) }]),
        scenarios: c.automation ? { plainEnd: scenarios.plainEnd } : scenarios,
        runs,
      })
    })
    // The browser's encoders mask with 0x7f, the plug-in rounds (Clamp7):
    // they agree only on whole values, which the engine must produce.
    expect(fractional, "fractional velocities or CC values").toBe(0)
    const json = `{"version":1,"cases":[\n${lines.join(",\n")}\n]}\n`
    if (process.env.UPDATE_HOST_PARITY_FIXTURE) writeFileSync(fixture, json)
    expect(readFileSync(fixture, "utf8")).toBe(json)
  })
})
