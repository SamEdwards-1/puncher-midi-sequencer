import { afterEach, describe, expect, it, vi } from "vitest"

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe("WASM initialization failure boundary", () => {
  it("retains a failed download instead of silently switching numerical engines", async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: false, status: 404 })
    vi.stubGlobal("fetch", fetcher)
    const { loadWasmRuntime } = await import("./WasmRuntime")
    await expect(loadWasmRuntime()).rejects.toThrow("download failed (404)")
    await expect(loadWasmRuntime()).rejects.toThrow("download failed (404)")
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
  it("surfaces corrupt or unsupported WASM initialization", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
      }),
    )
    const { loadWasmRuntime } = await import("./WasmRuntime")
    await expect(loadWasmRuntime()).rejects.toThrow()
  })
})
