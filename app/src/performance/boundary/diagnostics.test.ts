import { createDefaultPatch } from "@midiseq/core"
import { afterEach, expect, it, vi } from "vitest"

const runtime = vi.hoisted(() => ({ value: undefined as unknown }))
vi.mock("@midiseq/core", async (original) => ({
  ...(await original<typeof import("@midiseq/core")>()),
  loadWasmRuntime: async () => runtime.value,
}))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})
it("initializes an ABI2 benchmark worker without accessing removed legacy call", async () => {
  const messages: unknown[] = []
  const actor = {
    postMessage: (value: unknown) => messages.push(value),
    onmessage: undefined as unknown as (event: {
      data: unknown
    }) => Promise<void>,
  }
  runtime.value = {
    exports: { abi_version: () => 2 },
    measureCalls: false,
    batch: vi.fn(),
    batchBuffer: vi.fn(),
    lastMeasurement: {},
    createEngine: vi.fn(),
    memoryBytes: 65536,
  }
  vi.stubGlobal("self", actor)
  await import("./engine.worker")
  await actor.onmessage({
    data: { op: "init", mode: "wasm", patch: createDefaultPatch() },
  })
  expect(messages.at(-1)).not.toHaveProperty("error")
  expect(messages.at(-1)).toHaveProperty("memoryBytes", 65536)
})

import { validateDiagnostic } from "./diagnosticFormat"
import { createDiagnostics, type Stages } from "./diagnostics"

const binaryRuntime = (measured = false) => ({
  exports: { abi_version: () => 2 },
  createEngine: vi.fn(),
  memoryBytes: 65536,
  measureCalls: measured,
  lastMeasurement: {
    inputBytes: 128,
    outputBytes: 88,
    encodeMs: 1,
    allocMs: 2,
    copyInMs: 3,
    invokeMs: 4,
    copyOutMs: 5,
    decodeMs: 6,
    freeMs: 7,
  },
  batch: vi.fn((_records: { kind: string }[]) => ["result"]),
  batchBuffer: vi.fn((_records: { kind: string }[]) => new ArrayBuffer(88)),
})
it("keeps ABI2 diagnostic ownership and setup separate and counts object decoding once per invoke", async () => {
  const normal = binaryRuntime(),
    measured = binaryRuntime(true),
    create = vi.fn(async () => measured)
  let stages: Stages | null = {}
  const adapter = createDiagnostics(normal, create, () => stages)
  expect((await adapter.forJob(false)).runtime).toBe(normal)
  expect(create).not.toHaveBeenCalled()
  const diagnostic = await adapter.forJob(true)
  expect(diagnostic.runtime).toBe(measured)
  expect(diagnostic.format).toEqual({
    schema: 1,
    abiVersion: 2,
    encoding: "binary",
  })
  expect(diagnostic.setupMs).toBeGreaterThanOrEqual(0)
  expect(measured.batch([{ kind: "controls" }, { kind: "render" }])).toEqual([
    "result",
  ])
  measured.batch([{ kind: "render" }])
  adapter.flush()
  expect(stages).toMatchObject({
    calls: 2,
    inputBytes: 256,
    outputBytes: 176,
    copiedToWasmBytes: 256,
    copiedFromWasmBytes: 176,
    binaryInspectAndObjectDecodeMs: 12,
    invokeIncludesValidationComputeEncodingMs: 8,
    "calls/controls+render": 1,
    "calls/render": 1,
  })
  expect(Object.keys(stages)).not.toContain("jsonEncodeMs")
  expect(normal.batch).not.toHaveBeenCalled()
  expect(normal.measureCalls).toBe(false)
  expect((await adapter.forJob(true)).runtime).toBe(measured)
  expect(create).toHaveBeenCalledTimes(1)
  validateDiagnostic({
    abiVersion: 2,
    diagnostic: {
      diagnosticFormat: diagnostic.format,
      diagnosticSetupMs: diagnostic.setupMs,
      diagnostic: stages,
    },
  })
  stages = null
  measured.batch([{ kind: "snapshot" }])
})
it.each([
  "singleton",
  "unmeasured",
  "wrong-version",
  "missing-api",
])("refuses %s diagnostic runtime instead of fabricating ABI2 metrics", async (defect) => {
  const normal = binaryRuntime(),
    candidate =
      defect === "singleton" ? normal : binaryRuntime(defect !== "unmeasured")
  if (defect === "wrong-version") candidate.exports.abi_version = () => 1
  if (defect === "missing-api")
    candidate.batch = undefined as unknown as typeof candidate.batch
  const adapter = createDiagnostics(
    normal,
    async () => candidate,
    () => ({}),
  )
  await expect(adapter.forJob(true)).rejects.toThrow(
    /separately owned measured ABI2 runtime/,
  )
})
it("refuses unknown ABI at initialization with an actionable unsupported error", () => {
  const normal = binaryRuntime()
  normal.exports.abi_version = () => 3
  expect(() =>
    createDiagnostics(
      normal,
      async () => normal,
      () => null,
    ),
  ).toThrow(/Unsupported diagnostic ABI/)
})
it("retains explicit ABI1 JSON phase labels and results", async () => {
  const memory = new WebAssembly.Memory({ initial: 1 }),
    bytes = new TextEncoder().encode('{"ok":"legacy"}')
  new Uint8Array(memory.buffer, 512, bytes.length).set(bytes)
  let stages: Stages | null = null
  const normal = {
    createEngine: vi.fn(),
    memoryBytes: 65536,
    call: vi.fn((_request: unknown) => ({ ok: "original" })),
    exports: {
      abi_version: () => 1,
      memory,
      alloc: vi.fn(() => 128),
      dealloc: vi.fn(),
      invoke: vi.fn(() => 512),
      response_len: () => bytes.length,
    },
  }
  const create = vi.fn(async () => binaryRuntime(true)),
    adapter = createDiagnostics(normal, create, () => stages)
  expect(normal.call({ op: "snapshot", id: 1 })).toEqual({
    ok: "original",
  })
  const selected = await adapter.forJob(true)
  stages = {}
  expect(normal.call({ op: "snapshot", id: 1 })).toEqual({
    ok: "legacy",
  })
  expect(create).not.toHaveBeenCalled()
  expect(selected.format).toEqual({
    schema: 1,
    abiVersion: 1,
    encoding: "json",
  })
  expect(stages).toHaveProperty("invokeIncludesRustJSONMs")
  expect(stages).not.toHaveProperty("binaryEncodeMs")
  validateDiagnostic({
    abiVersion: 1,
    diagnostic: {
      diagnosticFormat: selected.format,
      diagnosticSetupMs: selected.setupMs,
      diagnostic: stages,
    },
  })
})

it("retains raw ABI2 calls and later facade decode without double-counting delegated convenience calls", async () => {
  const normal = binaryRuntime(),
    measured = Object.assign(binaryRuntime(true), {
      batchBuffer: vi.fn((_records: { kind: string }[]) => {
        measured.lastMeasurement = { ...measured.lastMeasurement, decodeMs: 6 }
        return new ArrayBuffer(88)
      }),
    })
  measured.batch = vi.fn((records: { kind: string }[]) => {
    measured.batchBuffer(records)
    measured.lastMeasurement.decodeMs += 2
    return ["result"]
  })
  const stages: Stages = {},
    adapter = createDiagnostics(
      normal,
      async () => measured,
      () => stages,
    )
  await adapter.forJob(true)
  measured.batchBuffer([{ kind: "render" }])
  // WasmEngine's convenience facade decodes only after batchBuffer returns.
  measured.lastMeasurement.decodeMs += 3
  measured.batch([{ kind: "snapshot" }])
  adapter.flush()
  expect(stages).toMatchObject({
    calls: 2,
    inputBytes: 256,
    outputBytes: 176,
    binaryInspectAndObjectDecodeMs: 17,
    "calls/render": 1,
    "calls/snapshot": 1,
  })
  adapter.flush()
  expect(stages.calls).toBe(2)
  expect(normal.batch).not.toHaveBeenCalled()
})

it("keeps diagnostic samples in their invocation stage across reset, excluded calls and the next job", async () => {
  const normal = binaryRuntime(),
    measured = binaryRuntime(true)
  const first: Stages = {},
    render: Stages = {},
    next: Stages = {}
  let stages: Stages | null = first
  const adapter = createDiagnostics(
    normal,
    async () => measured,
    () => stages,
  )
  measured.batch.mockImplementationOnce(() => {
    stages = render
    return ["result"]
  })
  await adapter.forJob(true)
  measured.batch([{ kind: "create" }])
  // A reset cannot move the preceding call into this new render destination.
  measured.batch([{ kind: "render" }])
  adapter.flush()
  stages = null
  measured.batch([{ kind: "snapshot" }])
  stages = next
  await adapter.forJob(true)
  measured.batch([{ kind: "controls" }])
  adapter.flush()
  expect(first).toMatchObject({ calls: 1, "calls/create": 1 })
  expect(render).toMatchObject({ calls: 1, "calls/render": 1 })
  expect(next).toMatchObject({ calls: 1, "calls/controls": 1 })
  expect(next).not.toHaveProperty("calls/snapshot")
  expect(render).not.toHaveProperty("calls/create")
})
it("refuses missing raw ABI2 diagnostic API rather than accepting unobserved native calls", async () => {
  const normal = binaryRuntime(),
    measured = binaryRuntime(true)
  const adapter = createDiagnostics(
    normal,
    async () => measured,
    () => ({}),
  )
  measured.batchBuffer = undefined as unknown as typeof measured.batchBuffer
  await expect(adapter.forJob(true)).rejects.toThrow(/measured ABI2 runtime/)
})
