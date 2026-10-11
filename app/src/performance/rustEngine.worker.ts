import {
  createEngine,
  type EngineFactory,
  type EngineSnapshot,
  exportMidi,
  loadWasmRuntime,
  type PatchJSON,
  playRound,
  previewStep,
  type WasmRuntime,
} from "@midiseq/core"
import { audioTimeline } from "../audio/renderAudio"

export type RustTask = "preview" | "round" | "midi" | "audioEvents" | "snapshot"
export interface RustJob {
  mode: "typescript" | "wasm"
  task: RustTask
  patch?: PatchJSON
  from: EngineSnapshot
}

let wasm: WasmRuntime | undefined
let resident: ReturnType<EngineFactory> | undefined
let factory: EngineFactory = createEngine
let patch: PatchJSON | undefined
self.onmessage = async ({ data }: MessageEvent<RustJob>) => {
  const start = performance.now()
  let initMs = 0
  try {
    patch = data.patch ?? patch
    if (!patch) throw new Error("Missing benchmark patch")
    if (data.mode === "wasm" && wasm === undefined) {
      const init = performance.now()
      wasm = await loadWasmRuntime()
      factory = wasm.createEngine
      initMs = performance.now() - init
    }
    const computeStart = performance.now()
    let value: unknown
    const options = {
      passes: 2,
      seed: 17,
      accentAmount: 20,
      voices: [0, 1, 2, 3] as const,
      ccs: [],
      layout: "combined" as const,
    }
    switch (data.task) {
      case "preview":
        value = previewStep(patch, 0, options, factory)
        break
      case "midi":
        value = exportMidi(patch, options, factory)
        break
      case "audioEvents":
        value = [
          ...audioTimeline(patch, { ...options, modulationCCs: true }, factory),
        ]
        break
      case "round": {
        if (wasm) {
          if (!resident) resident = factory(patch, { from: data.from })
          else
            (resident as import("@midiseq/core").WasmEngine).restore(data.from)
          value = playRound(resident)
        } else {
          const engine = factory(patch, { from: data.from })
          value = playRound(engine)
        }
        break
      }
      case "snapshot": {
        resident ??= factory(patch, { from: data.from })
        value = resident.snapshot()
        break
      }
    }
    const computeMs = performance.now() - computeStart
    self.postMessage(
      {
        value,
        computeMs,
        initMs,
        workerMs: performance.now() - start,
        memoryBytes: wasm?.memoryBytes ?? null,
      },
      {
        transfer: value instanceof Uint8Array ? [value.buffer] : [],
      },
    )
  } catch (error) {
    self.postMessage({ error: String(error) })
  }
}
