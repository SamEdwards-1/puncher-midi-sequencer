import {
  createEngine,
  type EngineFactory,
  loadWasmRuntime,
  type WasmRuntime,
} from "@midiseq/core"
import { ResidentBatchEngines } from "./residentBatchEngine"

export type BatchEngine =
  | { kind: "typescript"; factory: EngineFactory }
  | { kind: "wasm"; factory: EngineFactory; runtime: WasmRuntime }

let initializing: Promise<BatchEngine> | undefined

// The complete Rust engine is opt-in until end-to-end performance clears
// the rollout gate documented in performance/engine-wasm.md.
export const loadBatchEngine = (): Promise<BatchEngine> => {
  initializing ??=
    import.meta.env.VITE_BATCH_ENGINE === "wasm"
      ? loadWasmRuntime().then((runtime) => ({
          kind: "wasm",
          factory: new ResidentBatchEngines(runtime).factory,
          runtime,
        }))
      : Promise.resolve({ kind: "typescript", factory: createEngine })
  return initializing
}
