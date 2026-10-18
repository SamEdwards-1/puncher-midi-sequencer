import { readFileSync } from "node:fs"
import {
  createDefaultPatch,
  Engine,
  exportMidi,
  playRound,
  previewStep,
  setStepNotes,
  setVoice,
  stepEvents,
  WasmRuntime,
} from "@midiseq/core"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { parityFixtures } from "../../../packages/core/src/wasm/parityFixtures"
import { audioTimeline } from "../audio/renderAudio"
import { ResidentBatchEngines } from "./ResidentBatchEngine"

const clone = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(clone)
    : value !== null && typeof value === "object"
      ? Object.fromEntries(
          Object.entries(value).map(([key, each]) => [key, clone(each)]),
        )
      : value
beforeAll(() => vi.stubGlobal("structuredClone", clone))
afterAll(() => vi.unstubAllGlobals())
const bytes = readFileSync("../packages/core/src/wasm/engine.wasm")
const runtime = async () =>
  new WasmRuntime((await WebAssembly.instantiate(bytes)).instance)
const fixture = () =>
  setVoice(setStepNotes(createDefaultPatch(), 0, [60, 64]), 0, {
    rule: "random",
  })

describe("resident batch engines", () => {
  it("renders dense envelope previews without exhausting native response records", async () => {
    const pool = new ResidentBatchEngines(await runtime())
    const patch = fixture()
    patch.steps[0].envelopes = Array.from({ length: 28 }, (_, id) => ({
      id,
      cc: id,
      channel: 1,
      points: [{ time: 0, value: 64 }],
    }))
    try {
      expect(stepEvents(patch, 0, {}, pool.factory)).toEqual(
        stepEvents(patch, 0),
      )
    } finally {
      pool.dispose()
    }
  })

  it("restores RNG, actions, queued steps and continuation for every reused preview and export", async () => {
    const wasm = await runtime()
    const invoke = vi.spyOn(wasm, "batchBuffer")
    const pool = new ResidentBatchEngines(wasm)
    const patch = fixture()
    const options = { seed: 93, accentAmount: 27 }
    for (let repeat = 0; repeat < 3; repeat++) {
      expect(previewStep(patch, 0, options, pool.factory)).toEqual(
        previewStep(patch, 0, options),
      )
      expect(stepEvents(patch, 0, options, pool.factory)).toEqual(
        stepEvents(patch, 0, options),
      )
      const midi = {
        ...options,
        voices: [0] as const,
        ccs: [],
        layout: "combined" as const,
        passes: 2,
      }
      expect(exportMidi(patch, midi, pool.factory)).toEqual(
        exportMidi(patch, midi),
      )
    }
    expect(pool.size).toBe(1)
    expect(
      invoke.mock.calls.filter(([commands]) =>
        commands.some((c) => c.kind === "runtimeCreate"),
      ),
    ).toHaveLength(1)
    pool.dispose()
    expect(pool.size).toBe(0)
  })

  it("restores a caller snapshot without mutating it and reuses the handle after a patch edit", async () => {
    const pool = new ResidentBatchEngines(await runtime())
    const patch = fixture()
    const source = new Engine(patch, { seed: 19 })
    source.start()
    source.render(0.1)
    source.setActions({ hold: true, flip: true })
    source.queueStep(2)
    const from = source.snapshot()
    const before = structuredClone(from)
    for (const each of [patch, setVoice(patch, 0, { velocity: 101 }), patch]) {
      const engine = pool.factory(each, { from, accentAmount: 22 })
      try {
        expect(playRound(engine)).toEqual(
          playRound(new Engine(each, { from, accentAmount: 22 })),
        )
      } finally {
        engine.dispose?.()
      }
    }
    expect(from).toEqual(before)
    expect(pool.size).toBe(1)
    pool.dispose()
  })

  it("bounds native handles and releases leases after exceptions and owner disposal", async () => {
    const pool = new ResidentBatchEngines(await runtime(), 2)
    const patch = fixture()
    const a = pool.factory(patch)
    const b = pool.factory(patch)
    expect(() => pool.factory(patch)).toThrow(/busy/)
    a.dispose?.()
    const c = pool.factory(setVoice(patch, 0, { gate: 0.9 }))
    expect(pool.size).toBe(2)
    expect(() => a.setActions({ hold: true })).toThrow(/disposed/)
    expect(c.actions.hold).toBe(false)
    pool.dispose()
    expect(() => c.render(1)).toThrow(/disposed/)
    b.dispose?.()
    expect(() => pool.factory(patch)).toThrow(/disposed/)
  })
})

it("preserves recorded dense automation, derived rhythms and export bytes across repeated resident jobs", async () => {
  const pool = new ResidentBatchEngines(await runtime())
  const automation = (points: number) => {
    const patch = fixture()
    patch.size = 64
    patch.pace = "32ndT"
    patch.loop = { mode: "all", end: 63 }
    patch.voices.forEach((voice, index) => {
      voice.enabled = true
      voice.channel = index + 1
      voice.pace = "32ndT"
    })
    patch.steps.forEach((step, index) => {
      step.notes = [48 + (index % 12), 60, 64, 67]
      step.envelopes = [
        {
          id: index,
          cc: 74,
          channel: 1,
          points: Array.from({ length: points }, (_, point) => ({
            time: point / (points - 1) / 12,
            value: (point * 37) % 128,
          })),
        },
      ]
    })
    return patch
  }
  const patches = [
    automation(2),
    automation(256),
    ...parityFixtures()
      .filter(
        ({ name }) => name.includes("preset") || name === "direction random+",
      )
      .map(({ patch }) => patch),
  ]
  const options = { seed: 17, accentAmount: 13 }
  for (const patch of patches)
    for (let repeat = 0; repeat < 2; repeat++) {
      expect(previewStep(patch, 1, options, pool.factory)).toEqual(
        previewStep(patch, 1, options),
      )
      expect(stepEvents(patch, 1, options, pool.factory)).toEqual(
        stepEvents(patch, 1, options),
      )
      const midi = {
        ...options,
        voices: [0, 1, 2, 3] as const,
        ccs: [{ cc: 74, channel: 1 }],
        layout: repeat ? ("combined" as const) : ("perVoice" as const),
        passes: 1,
        modulationCCs: repeat === 1,
      }
      expect(exportMidi(patch, midi, pool.factory)).toEqual(
        exportMidi(patch, midi),
      )
      const timing = { ...options, passes: 1, modulationCCs: true }
      // Both normalization passes consume exactly this same seeded timeline.
      expect([...audioTimeline(patch, timing, pool.factory)]).toEqual([
        ...audioTimeline(patch, timing),
      ])
    }
  expect(pool.size).toBeLessThanOrEqual(2)
  pool.dispose()
})

it("caches only an immutable reset snapshot with the same patch and seed", async () => {
  // The reset snapshot is the one TS Engine the native lease builds; count
  // its constructions, since the profiling hook that reported them is gone.
  const snapshots = vi.spyOn(Engine.prototype, "snapshot")
  const pool = new ResidentBatchEngines(await runtime(), 2)
  const patch = fixture()
  const expected = [17, 17, 17, 93, 93].map((seed) => [
    ...audioTimeline(patch, {
      passes: 1,
      seed,
      accentAmount: 20,
      modulationCCs: true,
    }),
  ])
  const before = snapshots.mock.calls.length
  for (const [index, seed] of [17, 17, 17, 93, 93].entries()) {
    const options = { passes: 1, seed, accentAmount: 20, modulationCCs: true }
    expect([...audioTimeline(patch, options, pool.factory)]).toEqual(
      expected[index],
    )
  }
  expect(snapshots.mock.calls.length - before).toBe(2)
  snapshots.mockRestore()
  pool.dispose()
})

it("applies scalar and envelope deltas to the resident native handle without resending the patch", async () => {
  const wasm = await runtime()
  const invoke = vi.spyOn(wasm, "batchBuffer")
  const pool = new ResidentBatchEngines(wasm)
  const patch = fixture()
  patch.steps[0].envelopes = [
    { id: 1, cc: 74, channel: 1, points: [{ time: 0, value: 50 }] },
  ]
  previewStep(patch, 0, {}, pool.factory)
  const scalar = setVoice(patch, 0, { velocity: 99 })
  expect(previewStep(scalar, 0, {}, pool.factory)).toEqual(
    previewStep(scalar, 0),
  )
  const edited = {
    ...scalar,
    steps: scalar.steps.map((step, i) =>
      i
        ? step
        : {
            ...step,
            envelopes: step.envelopes.map((e) => ({
              ...e,
              points: [{ time: 0, value: 70 }],
            })),
          },
    ),
  }
  expect(stepEvents(edited, 0, {}, pool.factory)).toEqual(stepEvents(edited, 0))
  const kinds = invoke.mock.calls.flatMap(([commands]) =>
    commands.map((c) => c.kind),
  )
  expect(kinds).toContain("savedScalarPatch")
  expect(kinds).toContain("envelopePoints")
  expect(kinds).not.toContain("runtimePatch")
  pool.dispose()
})

it("snapshots pending mutable controls before preserving a resident continuation", async () => {
  const pool = new ResidentBatchEngines(await runtime())
  const patch = fixture()
  const engine = pool.factory(patch)
  const reference = new Engine(patch)
  try {
    for (const each of [engine, reference]) {
      each.actions.hold = true
      each.actions.sync = true
      each.selectedVoice = 2
    }
    const from = engine.snapshot()
    expect(from).toStrictEqual(reference.snapshot())
    engine.dispose?.()
    const next = pool.factory(patch, { from })
    try {
      expect(playRound(next)).toStrictEqual(
        playRound(new Engine(patch, { from: reference.snapshot() })),
      )
    } finally {
      next.dispose?.()
    }
  } finally {
    engine.dispose?.()
    pool.dispose()
  }
})
