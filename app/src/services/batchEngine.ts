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

const typescript = (): BatchEngine => ({
  kind: "typescript",
  factory: createEngine,
})

// The complete Rust engine is opt-in until end-to-end performance clears
// the rollout gate documented in performance/engine-wasm.md.
//
// A runtime that fails to load (asset missing, CSP, offline cache) falls
// back to the TypeScript engine rather than failing the worker: a rejected
// promise here would be cached for the worker's life, and each client
// restarts its worker on failure only to fail the same way, losing previews
// and exports for the session (#373). Logged once per worker.
export const loadBatchEngine = (): Promise<BatchEngine> => {
  initializing ??=
    import.meta.env.VITE_BATCH_ENGINE === "wasm"
      ? loadWasmRuntime().then(
          (runtime): BatchEngine => ({
            kind: "wasm",
            factory: new ResidentBatchEngines(runtime).factory,
            runtime,
          }),
          (error: unknown) => {
            console.warn(
              "WASM batch engine failed to load; using the TypeScript engine",
              error,
            )
            return typescript()
          },
        )
      : Promise.resolve(typescript())
  return initializing
}
