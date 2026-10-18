import { readFileSync } from "node:fs"
import { afterEach, vi } from "vitest"

// Run the established behavioral suite unchanged against the compiled Rust
// implementation. The TypeScript implementation remains the differential oracle.
vi.mock("../engine/Engine", async (original) => {
  const actual = await original<typeof import("../engine/Engine")>()
  const { WasmEngine } = await import("./WasmEngine")
  const { WasmRuntime } = await import("./WasmRuntime")
  const wasm = new WasmRuntime(
    (
      await WebAssembly.instantiate(
        readFileSync(new URL("./engine.wasm", import.meta.url)),
      )
    ).instance,
  )
  const engines: import("./WasmEngine").WasmEngine[] = []
  afterEach(() => {
    for (const engine of engines.splice(0)) engine.dispose()
  })
  return {
    ...actual,
    Engine: class extends WasmEngine {
      constructor(
        patch: import("../entities/types").PatchJSON,
        options?: import("../engine/Engine").EngineOptions,
      ) {
        super(wasm, patch, options)
        engines.push(this)
      }
    },
    createEngine: wasm.createEngine,
  }
})
