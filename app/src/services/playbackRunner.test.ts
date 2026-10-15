import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import {
  createDefaultPatch,
  createEngine,
  defaultModulation,
  Engine,
  WasmRuntime,
} from "@midiseq/core"
import { describe, expect, it, vi } from "vitest"
import type { PlaybackBatch } from "./playbackProtocol"
import { PlaybackResync, PlaybackRunner } from "./playbackRunner"
import { playbackRecord } from "./playbackWire"

const wasm = new WasmRuntime(
  (
    await WebAssembly.instantiate(
      readFileSync(resolve("../packages/core/src/wasm/engine.wasm")),
    )
  ).instance,
)
describe("resident playback engine", () => {
  for (const mode of ["create-only", "pause", "resume"] as const) {
    it(`keeps TS/WASM compact-edit revisions aligned after ${mode} initialization`, () => {
      const patch = createDefaultPatch()
      patch.steps[0].notes = [60]
      for (const factory of [createEngine, wasm.createEngine]) {
        const runner = new PlaybackRunner(factory)
        const create = { kind: "create" as const, patch, options: { seed: 17 } }
        const edit = {
          kind: "savedScalarPatch" as const,
          baseRevision: 1,
          voice: 0 as const,
          field: "velocity" as const,
          value: 90,
        }
        try {
          if (mode === "create-only") {
            runner.batch([create], 1)
            runner.batch([edit], 2)
          } else {
            runner.batch([create, { kind: mode }, edit], 1)
          }
          runner.batch(
            [{ kind: "start", beat: 0, from: null }],
            mode === "create-only" ? 2 : 1,
          )
          expect(runner.render(0.1, 4096).events).toContainEqual(
            expect.objectContaining({ type: "noteOn", voice: 0, velocity: 90 }),
          )
        } finally {
          runner.dispose()
        }
      }
    })
  }
  it("rejects overflowed playback horizons before allocating or mutating either backend", () => {
    for (const factory of [createEngine, wasm.createEngine]) {
      const create = vi.fn(factory),
        runner = new PlaybackRunner(create),
        patch = createDefaultPatch()
      expect(() =>
        runner.batch(
          [
            { kind: "create", patch, options: { seed: 17 } },
            { kind: "controls", actions: { hold: true } },
            {
              kind: "window",
              now: Number.MAX_VALUE,
              anchorTime: 0,
              anchorBeat: 0,
              tempo: 120,
              lookaheadMs: Number.MAX_VALUE,
              budget: 1,
            },
          ],
          1,
        ),
      ).toThrow(/finite playback horizon/)
      expect(create).not.toHaveBeenCalled()
      runner.batch([{ kind: "create", patch, options: { seed: 17 } }], 1)
      const engine = create.mock.results[0].value
      const before = engine.snapshot()
      expect(() =>
        runner.batch(
          [
            { kind: "controls", actions: { hold: true } },
            {
              kind: "window",
              now: Number.MAX_VALUE,
              anchorTime: 0,
              anchorBeat: 0,
              tempo: 120,
              lookaheadMs: Number.MAX_VALUE,
              budget: 1,
            },
          ],
          2,
        ),
      ).toThrow(/finite playback horizon/)
      expect(engine.snapshot()).toStrictEqual(before)
      runner.dispose()
    }
  })

  const patch = createDefaultPatch()
  patch.steps[0].notes = [60, 64]

  for (const [name, factory] of [
    ["typescript", createEngine],
    ["wasm", wasm.createEngine],
  ] as const) {
    it(`${name} seeks song position with bounded work and never emits skipped notes`, () => {
      const runner = new PlaybackRunner(factory)
      runner.command({ kind: "init", patch, seed: 19 })
      runner.command({ kind: "start", from: null, beat: 16 })
      const events = []
      let batch: PlaybackBatch
      let windows = 0
      do {
        batch = runner.render(17, 3)
        events.push(...batch.events)
        expect(++windows).toBeLessThan(10000)
      } while (!batch.done)
      const expected = new Engine(patch, { seed: 19 })
      expected.start()
      expected.render(16 - 1e-9)
      expect(events).toEqual(expected.render(17).events)
      expect(events.every((event) => event.beat >= 16)).toBe(true)
      runner.dispose()
    })

    it(`${name} preserves bounded continuation and snapshot rounds across ordered edits`, () => {
      const runner = new PlaybackRunner(factory)
      runner.command({ kind: "init", patch, seed: 19 })
      runner.command({ kind: "start", from: null })
      const events = []
      let batch: PlaybackBatch
      do {
        batch = runner.render(4, 3)
        events.push(...batch.events)
      } while (!batch.done)
      const expected = new Engine(patch, { seed: 19 })
      expected.start()
      expect(events).toEqual(expected.render(4).events)
      runner.command({ kind: "actions", actions: { hold: true } })
      runner.command({ kind: "selectedVoice", voice: 2 })
      runner.command({ kind: "accent", amount: 30 })
      runner.command({ kind: "queue", step: 1 })
      const next = runner.render(8, 4096)
      expect(next.rounds[0].from.actions.hold).toBe(true)
      expect(next.rounds[0].from.selectedVoice).toBe(2)
      runner.command({ kind: "stop", beat: 8 })
      expect(runner.render(9, 4096).events).toEqual([])
      runner.dispose()
    })
  }

  for (const [name, factory] of [
    ["typescript", createEngine],
    ["wasm", wasm.createEngine],
  ] as const) {
    it(`${name} preflights compact edits and retains render continuation across barriers`, () => {
      const patch = createDefaultPatch()
      patch.steps[0].notes = [60, 64]
      patch.steps[0].envelopes = [
        { id: 1, cc: 74, channel: 1, points: [{ time: 0, value: 50 }] },
      ]
      const runner = new PlaybackRunner(factory),
        reference = new PlaybackRunner()
      runner.batch(
        [
          { kind: "create", patch, options: { seed: 17 } },
          { kind: "start", beat: 0, from: null },
        ],
        1,
      )
      reference.command({ kind: "init", patch, seed: 17 })
      reference.command({ kind: "start", from: null })
      expect(runner.render(0.1, 4096)).toMatchObject({
        ...reference.render(0.1, 4096),
        ms: expect.any(Number),
      })
      expect(() =>
        runner.batch(
          [
            { kind: "controls", actions: { hold: true } },
            {
              kind: "envelopePoints",
              baseRevision: 0,
              step: 0,
              envelopeId: 1,
              points: [],
            },
          ],
          2,
        ),
      ).toThrow(PlaybackResync)
      const next = {
        ...patch,
        transposeAmt: 7,
        steps: patch.steps.map((s, i) => (i ? s : { ...s, notes: [67] })),
      }
      runner.batch(
        [
          {
            kind: "savedScalarPatch",
            baseRevision: 1,
            voice: null,
            field: "transposeAmt",
            value: 7,
          },
          { kind: "pause" },
          {
            kind: "patchDelta",
            baseRevision: 2,
            changes: [{ kind: "step", index: 0, fields: { notes: [67] } }],
          },
          { kind: "resume" },
        ],
        2,
      )
      reference.command({ kind: "patch", patch: next })
      const actual = runner.render(0.5, 4096),
        expected = reference.render(0.5, 4096)
      // jsdom structuredClone and binary decoding allocate in different realms.
      // Compare type/own keys and Object.is primitives, retaining -0/undefined.
      const compare = (a: unknown, b: unknown, path = "root"): void => {
        expect(typeof a, path).toBe(typeof b)
        if (
          a === null ||
          b === null ||
          typeof a !== "object" ||
          typeof b !== "object"
        ) {
          expect(Object.is(a, b), path).toBe(true)
          return
        }
        expect(Object.prototype.toString.call(a), path).toBe(
          Object.prototype.toString.call(b),
        )
        const keys = Object.keys(a).sort()
        expect(keys, path).toEqual(Object.keys(b).sort())
        for (const key of keys)
          compare(
            (a as Record<string, unknown>)[key],
            (b as Record<string, unknown>)[key],
            path + "." + key,
          )
      }
      compare({ ...actual, ms: 0 }, { ...expected, ms: 0 })
      runner.dispose()
      reference.dispose()
    })
  }
  it("preserves transport locate replay instead of emitting the skipped prefix through binary start", () => {
    const patch = createDefaultPatch()
    patch.steps[0].notes = [60]
    const runner = new PlaybackRunner(),
      reference = new PlaybackRunner()
    runner.batch(
      [
        { kind: "create", patch, options: { seed: 1 } },
        playbackRecord({ kind: "start", from: null, beat: 4 }),
      ],
      1,
    )
    reference.command({ kind: "init", patch, seed: 1 })
    reference.command({ kind: "start", from: null, beat: 4 })
    const actual = runner.render(4.2, 4096),
      expected = reference.render(4.2, 4096)
    expect(actual.events).toEqual(expected.events)
    expect(actual.rounds.map((r) => r.beat)).toEqual(
      expected.rounds.map((r) => r.beat),
    )
    runner.dispose()
    reference.dispose()
  })
  it("resyncs a direct derived pattern-length delta before initialization or controls mutate", () => {
    const patch = createDefaultPatch()
    patch.modulations = [
      defaultModulation(
        patch,
        { kind: "voice", voice: 0, setting: "euclidHits" },
        74,
      ),
    ]
    const factory = vi.fn(createEngine),
      runner = new PlaybackRunner(factory)
    expect(() =>
      runner.batch(
        [
          { kind: "create", patch, options: { seed: 1 } },
          { kind: "controls", actions: { hold: true } },
          {
            kind: "savedScalarPatch",
            baseRevision: 1,
            voice: 0,
            field: "patternLength",
            value: 8,
          },
        ],
        1,
      ),
    ).toThrow(PlaybackResync)
    expect(factory).not.toHaveBeenCalled()
  })
  it("rejects invalid later targets before allocating the initial resident engine", () => {
    const factory = vi.fn(createEngine),
      runner = new PlaybackRunner(factory),
      patch = createDefaultPatch()
    expect(() =>
      runner.batch(
        [
          { kind: "create", patch, options: { seed: 1 } },
          { kind: "controls", actions: { hold: true } },
          {
            kind: "envelopePoints",
            baseRevision: 1,
            step: 0,
            envelopeId: 999,
            points: [],
          },
        ],
        1,
      ),
    ).toThrow(PlaybackResync)
    expect(factory).not.toHaveBeenCalled()
  })
})
