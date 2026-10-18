import type { EngineFactory } from "@midiseq/core"
import {
  decodeEngineJSON,
  encodeEngineJSON,
} from "../../../../packages/core/src/wasm/engineJSON"
import { type DiagnosticFormat, diagnosticFormat } from "./diagnosticFormat"

export type Stages = Record<string, number>
export interface DiagnosticRuntime {
  createEngine: EngineFactory
  readonly memoryBytes: number
}
interface Exports {
  abi_version(): number
  memory: WebAssembly.Memory
  alloc(n: number): number
  dealloc(p: number, n: number): unknown
  invoke(p: number, n: number): number
  response_len(): number
}
interface LegacyRuntime extends DiagnosticRuntime {
  exports: Exports
  call(request: unknown): unknown
}
interface BinaryRuntime extends DiagnosticRuntime {
  exports: Exports
  readonly measureCalls: boolean
  lastMeasurement: Stages
  batch(records: { kind: string }[], identity?: unknown): unknown
  batchBuffer(records: { kind: string }[], identity?: unknown): unknown
}
const version = (runtime: DiagnosticRuntime) => {
  const exports = (runtime as { exports?: Partial<Exports> }).exports
  const abi = exports?.abi_version?.()
  if (abi !== 1 && abi !== 2) throw new Error("Unsupported diagnostic ABI")
  return abi
}
function instrumentLegacy(wasm: LegacyRuntime, getStages: () => Stages | null) {
  let stages: Stages | null = null
  const exports = wasm.exports
  const original = wasm.call.bind(wasm)
  const encoder = new TextEncoder(),
    decoder = new TextDecoder()
  const timed = <T>(stage: string, action: () => T): T => {
    const t = performance.now()
    try {
      return action()
    } finally {
      if (stages) stages[stage] = (stages[stage] ?? 0) + performance.now() - t
    }
  }
  wasm.call = (request) => {
    stages = getStages()
    if (!stages) return original(request)
    const text = timed("jsonEncodeMs", () => encodeEngineJSON(request))
    const bytes = timed("utf8EncodeMs", () => encoder.encode(text))
    const pointer = timed("allocateMs", () => exports.alloc(bytes.length))
    const operation = (request as { op: string }).op
    stages[`inputBytes/${operation}`] =
      (stages[`inputBytes/${operation}`] ?? 0) + bytes.length
    stages[`calls/${operation}`] = (stages[`calls/${operation}`] ?? 0) + 1
    stages.calls = (stages.calls ?? 0) + 1
    stages.inputBytes = (stages.inputBytes ?? 0) + bytes.length
    stages.copiedToWasmBytes = (stages.copiedToWasmBytes ?? 0) + bytes.length
    try {
      timed("copyToWasmMs", () =>
        new Uint8Array(exports.memory.buffer, pointer, bytes.length).set(bytes),
      )
      const output = timed("invokeIncludesRustJSONMs", () =>
        exports.invoke(pointer, bytes.length),
      )
      const length = exports.response_len()
      stages.outputBytes = (stages.outputBytes ?? 0) + length
      const encoded = timed("utf8DecodeMs", () =>
        decoder.decode(new Uint8Array(exports.memory.buffer, output, length)),
      )
      const result = timed("jsonDecodeMs", () => decodeEngineJSON(encoded)) as {
        error?: string
      }
      if (result.error !== undefined) throw new Error(result.error)
      return result
    } finally {
      timed("deallocateMs", () => exports.dealloc(pointer, bytes.length))
    }
  }
}

/** The facade may add object-decode time after raw return. Retain the sample
 * until the next outer call or an explicit worker boundary, never a later stage. */
function instrumentBinary(
  candidate: BinaryRuntime,
  getStages: () => Stages | null,
) {
  let depth = 0
  let pending:
    | { measurement: Stages; stages: Stages; operation: string }
    | undefined
  const flush = () => {
    if (!pending) return
    const { measurement, stages, operation } = pending
    pending = undefined
    const mapping = {
      encodeMs: "binaryEncodeMs",
      allocMs: "allocateMs",
      copyInMs: "copyToWasmMs",
      invokeMs: "invokeIncludesValidationComputeEncodingMs",
      copyOutMs: "copyFromWasmMs",
      decodeMs: "binaryInspectAndObjectDecodeMs",
      freeMs: "deallocateMs",
      inputBytes: "inputBytes",
      outputBytes: "outputBytes",
    }
    for (const [source, target] of Object.entries(mapping)) {
      const value = measurement[source]
      if (!Number.isFinite(value) || value < 0)
        throw new Error("Missing binary diagnostic measurement")
      stages[target] = (stages[target] ?? 0) + value
    }
    if (measurement.inputBytes <= 0 || measurement.outputBytes <= 0)
      throw new Error("Missing binary diagnostic bytes")
    stages.calls = (stages.calls ?? 0) + 1
    stages.copiedToWasmBytes =
      (stages.copiedToWasmBytes ?? 0) + measurement.inputBytes
    stages.copiedFromWasmBytes =
      (stages.copiedFromWasmBytes ?? 0) + measurement.outputBytes
    stages[`calls/${operation}`] = (stages[`calls/${operation}`] ?? 0) + 1
    stages[`inputBytes/${operation}`] =
      (stages[`inputBytes/${operation}`] ?? 0) + measurement.inputBytes
  }
  for (const method of ["batch", "batchBuffer"] as const) {
    const original = candidate[method].bind(candidate)
    candidate[method] = (...args) => {
      const outer = depth === 0
      if (outer) flush()
      const stages = outer ? getStages() : null
      const operation = outer
        ? args[0].map((record) => record.kind).join("+") || "empty"
        : ""
      depth++
      try {
        const result = original(...args)
        if (outer && stages)
          pending = {
            measurement: candidate.lastMeasurement,
            stages,
            operation,
          }
        return result
      } finally {
        depth--
      }
    }
  }
  return flush
}

/** Harness-only adapter. ABI2 diagnostic setup never changes the normal singleton. */
export function createDiagnostics(
  normal: DiagnosticRuntime,
  createMeasured: () => Promise<DiagnosticRuntime>,
  getStages: () => Stages | null,
) {
  const abi = version(normal)
  if (abi === 1) {
    if (typeof (normal as LegacyRuntime).call !== "function")
      throw new Error("Unsupported legacy diagnostic API")
    instrumentLegacy(normal as LegacyRuntime, getStages)
  } else if (
    typeof (normal as BinaryRuntime).batch !== "function" ||
    typeof (normal as BinaryRuntime).batchBuffer !== "function"
  ) {
    throw new Error("Unsupported binary diagnostic API")
  }
  let measured: BinaryRuntime | undefined
  let flush = () => {}
  return {
    flush: () => flush(),
    abiVersion: abi,
    async forJob(diagnostic: boolean) {
      flush()
      let runtime = normal
      let setupMs = 0
      let format: DiagnosticFormat | undefined
      if (diagnostic) {
        const start = performance.now()
        format = diagnosticFormat(abi)
        if (abi === 2) {
          if (!measured) {
            const candidate = (await createMeasured()) as BinaryRuntime
            if (
              candidate === normal ||
              version(candidate) !== 2 ||
              candidate.measureCalls !== true ||
              typeof candidate.batch !== "function" ||
              typeof candidate.batchBuffer !== "function"
            ) {
              throw new Error(
                "Diagnostic requires a separately owned measured ABI2 runtime",
              )
            }
            flush = instrumentBinary(candidate, getStages)
            measured = candidate
          }
          runtime = measured
        }
        setupMs = performance.now() - start
      }
      return { runtime, factory: runtime.createEngine, setupMs, format }
    },
  }
}
