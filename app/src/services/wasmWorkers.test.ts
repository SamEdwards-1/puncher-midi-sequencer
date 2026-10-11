import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { createDefaultPatch, Engine, WasmRuntime } from "@midiseq/core"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { audioTimeline } from "../audio/renderAudio"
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

beforeEach(() => vi.stubEnv("VITE_BATCH_ENGINE", "wasm"))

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
    const create = vi.spyOn(wasm, "createEngine")
    vi.doMock("@midiseq/core", async (original) => ({
      ...(await original<object>()),
      loadWasmRuntime: async () => wasm,
    }))
    await import("./roundPreview.worker")
    const engine = new Engine(patch)
    engine.start()
    await worker.onmessage({
      data: { id: 1, revision: 1, patch, from: engine.snapshot() },
    })
    await worker.onmessage({
      data: { id: 2, revision: 1, from: engine.snapshot() },
    })
    expect(create).toHaveBeenCalledTimes(1)
    expect(postMessage.mock.calls[1][0].notes).toEqual(
      postMessage.mock.calls[0][0].notes,
    )
    create.mockRestore()
  })
  for (const file of ["stepWork", "roundPreview", "midiExport"] as const) {
    it(`reports ${file} worker initialization failure through its existing failure channel`, async () => {
      vi.useFakeTimers()
      const worker = {
        postMessage: vi.fn(),
        onmessage: undefined as unknown as (event: {
          data: unknown
        }) => Promise<void>,
      }
      vi.stubGlobal("self", worker)
      vi.doMock("@midiseq/core", async (original) => ({
        ...(await original<object>()),
        loadWasmRuntime: async () => {
          throw new Error("WASM unavailable")
        },
      }))
      if (file === "stepWork") await import("./stepWork.worker")
      else if (file === "roundPreview") await import("./roundPreview.worker")
      else await import("./midiExport.worker")
      await worker.onmessage({
        data: { id: 1, kind: "preview", patch, step: 0, options },
      })
      if (file === "midiExport")
        expect(worker.postMessage).toHaveBeenCalledWith({
          kind: "error",
          message: "WASM unavailable",
        })
      else expect(() => vi.runAllTimers()).toThrow("WASM unavailable")
    })
  }
  it("reports audio worker initialization failure before synthesis or encoding", async () => {
    const worker = {
      postMessage: vi.fn(),
      onmessage: undefined as unknown as (event: {
        data: unknown
      }) => Promise<void>,
    }
    vi.stubGlobal("self", worker)
    vi.doMock("@midiseq/core", async (original) => ({
      ...(await original<object>()),
      loadWasmRuntime: async () => {
        throw new Error("WASM unavailable")
      },
    }))
    await import("../audio/renderAudio.worker")
    await worker.onmessage({ data: { type: "render", request: { patch } } })
    expect(worker.postMessage).toHaveBeenCalledWith(
      { type: "error", message: "WASM unavailable" },
      { transfer: [] },
    )
  })
})
