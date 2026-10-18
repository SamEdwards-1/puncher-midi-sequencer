import { readFileSync } from "node:fs"
import { createDefaultPatch } from "../src/entities/defaults"
import type { PatchJSON } from "../src/entities/types"
import { debugJSON } from "../src/wasm/engineJSON"
import {
  type AbiMeasurement,
  emptyMeasurement,
  WasmRuntime,
} from "../src/wasm/WasmRuntime"

const fields = [
  "encodeMs",
  "allocMs",
  "copyInMs",
  "invokeMs",
  "copyOutMs",
  "decodeMs",
  "freeMs",
  "phaseSumMs",
] as const
type Sample = AbiMeasurement & { phaseSumMs: number }
const summary = (samples: Sample[]) => ({
  samples: samples.length,
  inputBytes: samples[0].inputBytes,
  outputBytes: samples[0].outputBytes,
  phases: Object.fromEntries(
    fields.map((field) => {
      const values = samples
        .map((sample) => sample[field])
        .sort((a, b) => a - b)
      return [
        field,
        {
          min: values[0],
          median: values[Math.floor(values.length / 2)],
          p95: values[Math.ceil(values.length * 0.95) - 1],
          max: values.at(-1),
        },
      ]
    }),
  ),
})
export async function measureBinaryAbi() {
  const bytes = readFileSync(
    new URL("../src/wasm/engine.wasm", import.meta.url),
  )
  const rows: unknown[] = []
  for (const points of [2, 256]) {
    const patch = createDefaultPatch()
    for (const [step, own] of patch.steps.entries()) {
      own.notes = [60, 64, 67, 72]
      own.envelopes = [
        {
          id: step - 32,
          cc: 74,
          channel: 1,
          points: Array.from({ length: points }, (_, i) => ({
            time: (i / points) * 0.25,
            value: i % 128,
          })),
        },
      ]
    }
    // Each runtime reports through onMeasurement (#381); the bench keeps the
    // last sample per runtime where the old `lastMeasurement` field was.
    const make = async () => {
      const last = { sample: emptyMeasurement() }
      const runtime = new WasmRuntime(
        (await WebAssembly.instantiate(bytes)).instance,
        {
          onMeasurement: (sample) => {
            last.sample = sample
          },
        },
      )
      return { runtime, last }
    }
    const { runtime, last } = await make(),
      { runtime: jsonRuntime, last: jsonLast } = await make()
    const record = (format: string, operation: string, samples: Sample[]) =>
      rows.push({
        fixture: `64x${points}`,
        format,
        operation,
        ...summary(samples),
      })
    const sample = (fn: () => unknown) => {
      fn()
      return {
        ...last.sample,
        phaseSumMs: Object.entries(last.sample)
          .filter(([key]) => key.endsWith("Ms"))
          .reduce((sum, [, value]) => sum + value, 0),
      }
    }
    const engine = runtime.createEngine(patch)
    record("binary", "first-create", [
      {
        ...last.sample,
        phaseSumMs: Object.entries(last.sample)
          .filter(([k]) => k.endsWith("Ms"))
          .reduce((sum, [, v]) => sum + v, 0),
      },
    ])
    const debug = (r: unknown) => {
      const result = debugJSON(jsonRuntime, r) as {
        ok: unknown
        error?: string
      }
      last.sample = { ...jsonLast.sample }
      return result
    }
    const created = debug({ op: "create", patch, seed: 1 })
    if (created.error || typeof created.ok !== "number")
      throw new Error("Diagnostic create failed")
    const id = created.ok
    record("json-debug", "first-create", [
      {
        ...last.sample,
        phaseSumMs: Object.entries(last.sample)
          .filter(([k]) => k.endsWith("Ms"))
          .reduce((sum, [, v]) => sum + v, 0),
      },
    ])
    const warm = (
      format: string,
      operation: string,
      fn: (i: number) => unknown,
      n = 100,
    ) => {
      for (let i = 0; i < 10; i++) fn(i)
      record(
        format,
        operation,
        Array.from({ length: n }, (_, i) => sample(() => fn(i))),
      )
    }
    warm(
      "binary",
      "create",
      () => {
        const e = runtime.createEngine(patch)
        const created = { ...last.sample }
        e.dispose()
        last.sample = created
      },
      points === 256 ? 20 : 50,
    )
    warm(
      "json-debug",
      "create",
      () => {
        const c = debug({ op: "create", patch, seed: 1 })
        const created = { ...last.sample }
        debug({ op: "dispose", id: c.ok })
        last.sample = created
      },
      points === 256 ? 20 : 50,
    )
    warm("binary", "control", (i) => engine.setActions({ hold: !!(i % 2) }))
    warm("json-debug", "control", (i) =>
      debug({ op: "actions", id, actions: { hold: !!(i % 2) } }),
    )
    let current: PatchJSON = patch
    warm("binary", "scalar-edit", (i) => {
      current = { ...current, transposeAmt: i % 24 }
      engine.setPatch(current)
    })
    warm(
      "json-debug",
      "scalar-edit",
      (i) =>
        debug({ op: "patch", id, patch: { ...patch, transposeAmt: i % 24 } }),
      points === 256 ? 20 : 100,
    )
    warm("binary", "point-edit", (i) => {
      current = {
        ...current,
        steps: current.steps.map((own, j) =>
          j
            ? own
            : {
                ...own,
                envelopes: own.envelopes.map((e) => ({
                  ...e,
                  points: e.points.map((p, k) =>
                    k ? p : { ...p, value: i % 128 },
                  ),
                })),
              },
        ),
      }
      engine.setPatch(current)
    })
    warm(
      "json-debug",
      "point-edit",
      (i) =>
        debug({
          op: "patch",
          id,
          patch: {
            ...patch,
            steps: patch.steps.map((own, j) =>
              j
                ? own
                : {
                    ...own,
                    envelopes: own.envelopes.map((e) => ({
                      ...e,
                      points: e.points.map((p, k) =>
                        k ? p : { ...p, value: i % 128 },
                      ),
                    })),
                  },
            ),
          },
        }),
      points === 256 ? 20 : 100,
    )
    engine.setPatch(patch)
    engine.setActions({ hold: false })
    debug({ op: "patch", id, patch })
    debug({ op: "actions", id, actions: { hold: false } })
    engine.start()
    debug({ op: "start", id, beat: 0 })
    const from = engine.snapshot(),
      jsonFrom = debug({ op: "snapshot", id }).ok
    warm("binary", "render", () => {
      engine.restore(from)
      engine.render(0.25, 4096)
    })
    warm("json-debug", "render", () => {
      debug({ op: "restore", id, snapshot: jsonFrom })
      debug({ op: "render", id, beat: 0.25, budget: 4096 })
    })
    warm("binary", "snapshot", () => engine.snapshot())
    warm("json-debug", "snapshot", () => debug({ op: "snapshot", id }))
    warm("binary", "restore", () => engine.restore(from))
    warm("json-debug", "restore", () =>
      debug({ op: "restore", id, snapshot: jsonFrom }),
    )
    rows.push({
      fixture: `64x${points}`,
      binaryMemoryBytes: runtime.memoryBytes,
      jsonMemoryBytes: jsonRuntime.memoryBytes,
      notes:
        "Separate resident binary and diagnostic modules; pages are a high-water mark, not live allocation bytes.",
    })
    engine.dispose()
    debug({ op: "dispose", id })
  }
  return rows
}
