import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import {
  createDefaultPatch,
  decodeBinaryMessage,
  Engine,
  WasmRuntime,
} from "@midiseq/core"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { audioTimeline } from "../audio/renderAudio"
import { BatchPatchSender } from "./batchTransport"
import { runMidiExport } from "./midiExportRunner"
import { runStepWork } from "./stepWorkRunner"

const wasm = new WasmRuntime(
  (
    await WebAssembly.instantiate(
      readFileSync(resolve("../packages/core/src/wasm/engine.wasm")),
    )
  ).instance,
)
const options = {
  voices: [0, 1, 2, 3] as const,
  ccs: [],
  layout: "combined" as const,
  passes: 2,
  seed: 17,
}
const patch = createDefaultPatch()
patch.steps[0].notes = [60, 64]
patch.steps[1].notes = [67]

const originalClone = globalThis.structuredClone
const browserRealm = (value: unknown): unknown =>
  Array.isArray(value)
    ? Array.from(value, browserRealm)
    : value !== null &&
        typeof value === "object" &&
        Object.prototype.toString.call(value) === "[object Object]"
      ? Object.fromEntries(
          Object.entries(value).map(([key, each]) => [key, browserRealm(each)]),
        )
      : value
beforeEach(() => {
  vi.stubEnv("VITE_BATCH_ENGINE", "wasm")
  vi.stubGlobal(
    "structuredClone",
    (value: unknown, options?: StructuredSerializeOptions) =>
      browserRealm(originalClone(value, options)),
  )
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.doUnmock("@midiseq/core")
  vi.resetModules()
})

describe("batch consumers with the compiled Rust engine", () => {
  it("keeps TypeScript as the default without initializing WASM", async () => {
    vi.stubEnv("VITE_BATCH_ENGINE", "")
    const loadWasmRuntime = vi
      .fn()
      .mockRejectedValue(new Error("WASM unavailable"))
    vi.doMock("@midiseq/core", async (original) => ({
      ...(await original<object>()),
      loadWasmRuntime,
    }))
    const { loadBatchEngine } = await import("./batchEngine")
    expect((await loadBatchEngine()).kind).toBe("typescript")
    expect(loadWasmRuntime).not.toHaveBeenCalled()
  })
  it("preserves prepared preview, step MIDI and full MIDI replies", () => {
    for (const kind of ["preview", "events", "midi"] as const) {
      const job =
        kind === "midi"
          ? { kind, id: 1, patch, step: 1, options }
          : { kind, id: 1, patch, step: 1, accentAmount: 20 }
      expect(runStepWork(job, wasm.createEngine)).toEqual(runStepWork(job))
    }
    expect(runMidiExport({ patch, options }, wasm.createEngine)).toEqual(
      runMidiExport({ patch, options }),
    )
  })
  it("preserves the exact deduplicated audio synth input timeline", () => {
    const timing = {
      passes: 2,
      seed: 17,
      accentAmount: 20,
      modulationCCs: true,
    }
    expect([...audioTimeline(patch, timing, wasm.createEngine)]).toEqual([
      ...audioTimeline(patch, timing),
    ])
  })
  it("keeps round patches resident and restores each incoming live snapshot", async () => {
    const postMessage = vi.fn()
    const worker = {
      postMessage,
      onmessage: undefined as unknown as (event: {
        data: unknown
      }) => Promise<void>,
    }
    vi.stubGlobal("self", worker)
    const create = vi.spyOn(wasm, "batchBuffer")
    vi.doMock("@midiseq/core", async (original) => ({
      ...(await original<object>()),
      loadWasmRuntime: async () => wasm,
    }))
    await import("./roundPreview.worker")
    const engine = new Engine(patch)
    engine.start()
    const sender = new BatchPatchSender()
    for (const id of [1, 2])
      await worker.onmessage({
        data: sender.encode(id, 1, patch, {
          kind: "preview",
          mode: "round",
          from: engine.snapshot(),
          budget: 256,
        }),
      })
    expect(
      create.mock.calls.filter(([records]) =>
        records.some((r) => r.kind === "runtimeCreate"),
      ),
    ).toHaveLength(1)
    const notes = (index: number) =>
      decodeBinaryMessage(postMessage.mock.calls[index][0]).records.filter(
        (r) => r.kind === "previewNote",
      )
    expect(notes(1)).toEqual(notes(0))
    create.mockRestore()
  })
  for (const file of ["stepWork", "roundPreview", "midiExport"] as const) {
    // An opt-in runtime that fails to load is not a worker failure: the
    // client would restart the worker only to fail the same way (#373).
    it(`falls ${file} worker back to the TypeScript engine when the opted-in WASM runtime fails to load`, async () => {
      vi.useFakeTimers()
      const worker = {
        postMessage: vi.fn(),
        onmessage: undefined as unknown as (event: {
          data: unknown
        }) => Promise<void>,
      }
      vi.stubGlobal("self", worker)
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
      vi.doMock("@midiseq/core", async (original) => ({
        ...(await original<object>()),
        loadWasmRuntime: async () => {
          throw new Error("WASM unavailable")
        },
      }))
      if (file === "stepWork") await import("./stepWork.worker")
      else if (file === "roundPreview") await import("./roundPreview.worker")
      else await import("./midiExport.worker")
      const sender = new BatchPatchSender()
      const operation =
        file === "midiExport"
          ? { kind: "export" as const, patch, options, budget: 256 }
          : {
              kind: "preview" as const,
              mode:
                file === "roundPreview"
                  ? ("round" as const)
                  : ("step" as const),
              step: 0,
              from: new Engine(patch).snapshot(),
              budget: 256,
            }
      await worker.onmessage({ data: sender.encode(1, 1, patch, operation) })
      const wire = worker.postMessage.mock.calls[0][0]
      const reply = decodeBinaryMessage(
        file === "midiExport" ? wire.packet : wire,
      )
      expect(reply.kind).not.toBe("error")
      expect(reply.records.length).toBeGreaterThan(0)
      expect(warn).toHaveBeenCalledTimes(1)
      warn.mockRestore()
    })
  }
  for (const file of ["midiExport", "audio"] as const) {
    it(`fails ${file} worker malformed packets through Worker.onerror instead of an unhandled promise`, async () => {
      vi.useFakeTimers()
      const worker = {
        postMessage: vi.fn(),
        onmessage: undefined as unknown as (event: {
          data: unknown
        }) => Promise<void>,
      }
      vi.stubGlobal("self", worker)
      if (file === "midiExport") await import("./midiExport.worker")
      else await import("../audio/renderAudio.worker")
      const packet = new ArrayBuffer(0)
      await worker
        .onmessage({
          data:
            file === "midiExport"
              ? packet
              : { type: "render", job: 1, packet, request: {} },
        })
        .catch(() => {})
      expect(() => vi.runAllTimers()).toThrow()
      expect(worker.postMessage).not.toHaveBeenCalled()
    })
  }
  it("falls the audio worker back to the TypeScript engine when the opted-in WASM runtime fails to load", async () => {
    const worker = {
      postMessage: vi.fn(),
      onmessage: undefined as unknown as (event: {
        data: unknown
      }) => Promise<void>,
    }
    vi.stubGlobal("self", worker)
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    vi.doMock("@midiseq/core", async (original) => ({
      ...(await original<object>()),
      loadWasmRuntime: async () => {
        throw new Error("WASM unavailable")
      },
    }))
    await import("../audio/renderAudio.worker")
    const sender = new BatchPatchSender()
    await worker.onmessage({
      data: {
        type: "render",
        job: 1,
        packet: sender.encode(1, 1, patch, {
          kind: "export",
          patch,
          options,
          budget: 256,
        }),
        request: {},
      },
    })
    // The job gets as far as synthesis (which this environment lacks):
    // the runtime's failure to load is no longer the worker's.
    expect(worker.postMessage).not.toHaveBeenCalledWith(
      expect.objectContaining({ message: "WASM unavailable" }),
      expect.anything(),
    )
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
  })
})
