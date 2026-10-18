/**
 * The ABI exchange with the Rust engine: one module/session per worker. It
 * owns the sequence counter, the reserved IO storage and the linear-memory
 * copies; records go in and come back through the versioned binary protocol
 * (../binary, BINARY_ABI.md). WasmEngine.ts is the resident facade over it;
 * engineJSON.ts holds the diagnostic JSON path (#381).
 *
 * Instrumentation is opt-in: with no `onMeasurement` the exchange never
 * reads the clock. Benches (bench/measureAbi.ts, performance/batchBench)
 * pass one and receive a sample per batch or debugJSON call.
 *
 * === SECTION MAP ===
 * - exports/measurement types
 * - WasmRuntime: IO storage · output budget · exchange · batch
 * - loader
 */
import {
  BINARY_HEADER_BYTES,
  BINARY_LIMITS,
  type BinaryCommand,
  type BinaryIdentity,
  BinaryProtocolError,
  type BinaryResult,
  decodeBinaryMessage,
  encodeBinaryMessage,
  inspectBinaryMessage,
} from "../binary"
import type { EngineOptions } from "../engine/Engine"
import type { PatchJSON } from "../entities/types"
import { WasmEngine } from "./WasmEngine"

// === EXPORTS AND MEASUREMENT TYPES ===

interface EngineExports extends WebAssembly.Exports {
  memory: WebAssembly.Memory
  abi_version(): number
  alloc(length: number): number
  dealloc(pointer: number, length: number): number
  invoke(pointer: number, length: number): number
  invoke_json_debug(pointer: number, length: number): number
  response_len(): number
  reserve_io(input: number, output: number): number
  input_ptr(): number
  invoke_reserved(length: number): number
  response_ptr(): number
  io_input_capacity(): number
  io_output_capacity(): number
  release_io(): number
}

/** One exchange's phase timings (ms) and sizes, as `onMeasurement` reports them. */
export interface AbiMeasurement {
  inputBytes: number
  outputBytes: number
  encodeMs: number
  allocMs: number
  copyInMs: number
  invokeMs: number
  copyOutMs: number
  decodeMs: number
  freeMs: number
}
export const emptyMeasurement = (): AbiMeasurement => ({
  inputBytes: 0,
  outputBytes: 0,
  encodeMs: 0,
  allocMs: 0,
  copyInMs: 0,
  invokeMs: 0,
  copyOutMs: 0,
  decodeMs: 0,
  freeMs: 0,
})
export interface WasmRuntimeOptions {
  /** Receives one sample after each batch or debugJSON exchange that reached
   * the decode step. Timing runs only when set; a refused exchange reports
   * nothing. */
  onMeasurement?: (sample: AbiMeasurement) => void
}

// === WASM RUNTIME ===

/** One module/session per worker; ordinary buffers cross the linear-memory boundary. */
export class WasmRuntime {
  private readonly exports: EngineExports
  private sequence = 0
  private invocationStarted = false
  private inputHighWater = 0
  private outputHighWater = 0
  private envelopeBound = 0
  private debugUsed = false
  readonly onMeasurement?: (sample: AbiMeasurement) => void
  constructor(
    instance: WebAssembly.Instance,
    options: WasmRuntimeOptions = {},
  ) {
    this.exports = instance.exports as EngineExports
    this.onMeasurement = options.onMeasurement
    if (this.exports.abi_version() !== 2)
      throw new Error("Unsupported sequencer WASM ABI")
  }
  // --- IO storage ---
  /** Actual retained IO bytes and observed usage, distinct from total linear memory/live heap. */
  get ioStorage() {
    return {
      inputReservedBytes: this.exports.io_input_capacity(),
      outputReservedBytes: this.exports.io_output_capacity(),
      inputHighWaterBytes: this.inputHighWater,
      outputHighWaterBytes: this.outputHighWater,
    }
  }
  releaseIO(): void {
    if (this.exports.release_io() !== 0)
      throw new BinaryProtocolError("sequence", "WASM IO owner busy")
  }
  get memoryBytes() {
    return this.exports.memory.buffer.byteLength
  }
  // --- output budget ---
  private outputBudget(records: BinaryCommand[]): number | undefined {
    // Track a conservative maximum across all this session's handles and failed proposals.
    // Full patches/delta replacements can add envelopes; point/scalar edits cannot add them.
    for (const record of records) {
      if (
        record.kind === "create" ||
        record.kind === "runtimeCreate" ||
        record.kind === "patch" ||
        record.kind === "runtimePatch"
      ) {
        for (const step of record.patch.steps)
          this.envelopeBound = Math.max(
            this.envelopeBound,
            step.envelopes.length,
          )
      } else if (record.kind === "patchDelta") {
        for (const change of record.changes)
          if (change.kind === "envelopes")
            this.envelopeBound = Math.max(
              this.envelopeBound,
              change.value.length,
            )
      }
    }
    // Snapshot sent-map size and model changes made through debug are data-dependent.
    if (this.debugUsed || records.some((record) => record.kind === "snapshot"))
      return undefined
    // Per work unit the engine emits at most max(N + 4, 11) records, N the
    // largest step-envelope count: a sequence tick N+4, an envelope tick N,
    // a voice tick 11 (ratchet <= 4), a note-off tick 1 (session.rs
    // `unit_records`; BINARY_ABI.md "Output budget"). Same formula as the
    // native preflight, so a budget it admits this reservation also fits.
    // All fixed records, including headers/alignment, are <=40 bytes (status<=24).
    let count = 1
    for (const record of records) {
      let addition = 0
      if (record.kind === "render") {
        if (!Number.isSafeInteger(record.budget) || record.budget < 0)
          return undefined
        // Native rejects larger budgets before applying any commands (no clamp).
        if (record.budget > 4096) return 32768
        addition = record.budget * Math.max(this.envelopeBound + 4, 11) + 1
      } else if (record.kind === "stop") addition = 4
      else if (record.kind === "create" || record.kind === "runtimeCreate")
        addition = 1
      if (
        !Number.isSafeInteger(addition) ||
        !Number.isSafeInteger(count + addition)
      )
        return undefined
      count = Math.min(BINARY_LIMITS.records, count + addition)
    }
    // Native encode_into independently rejects >MAX_RECORDS inside transaction rollback.
    // The largest semantic error string is 4096 chars (at most 8192 UTF16 units).
    return Math.max(32768, BINARY_HEADER_BYTES + count * 40)
  }
  // --- exchange ---
  private reservedExchange(
    input: ArrayBuffer,
    outputBudget: number,
    sample: AbiMeasurement | null,
  ): ArrayBuffer {
    if (sample) sample.inputBytes = input.byteLength
    const page = (bytes: number) => Math.ceil(bytes / 65536) * 65536
    let start = sample ? performance.now() : 0
    const status = this.exports.reserve_io(
      page(input.byteLength),
      page(outputBudget),
    )
    if (sample) sample.allocMs = performance.now() - start
    if (status !== 0)
      throw new BinaryProtocolError(
        "limit",
        `WASM IO reserve refused (${status})`,
      )
    const pointer = this.exports.input_ptr() >>> 0
    const memory = this.exports.memory.buffer
    if (!pointer || pointer > memory.byteLength - input.byteLength)
      throw new BinaryProtocolError("malformed", "WASM input bounds")
    if (sample) start = performance.now()
    new Uint8Array(memory, pointer, input.byteLength).set(new Uint8Array(input))
    if (sample) sample.copyInMs = performance.now() - start
    this.inputHighWater = Math.max(this.inputHighWater, input.byteLength)
    if (sample) start = performance.now()
    this.invocationStarted = true
    const invoked = this.exports.invoke_reserved(input.byteLength)
    if (sample) sample.invokeMs = performance.now() - start
    if (invoked !== 0) {
      if (invoked === 1 || invoked === 3 || invoked === 4)
        this.invocationStarted = false
      throw new BinaryProtocolError(
        invoked === 2 ? "limit" : "malformed",
        `WASM IO invoke refused (${invoked})`,
      )
    }
    // Command/model/event allocations may grow memory even with fixed IO storage.
    const memoryAfter = this.exports.memory.buffer,
      output = this.exports.response_ptr() >>> 0,
      length = this.exports.response_len() >>> 0
    if (
      !output ||
      length < BINARY_HEADER_BYTES ||
      length > BINARY_LIMITS.bytes ||
      output > memoryAfter.byteLength - length
    )
      throw new BinaryProtocolError("malformed", "WASM response bounds")
    if (sample) sample.outputBytes = length
    this.outputHighWater = Math.max(this.outputHighWater, length)
    if (sample) start = performance.now()
    const result = new Uint8Array(memoryAfter, output, length).slice().buffer
    if (sample) sample.copyOutMs = performance.now() - start
    return result
  }
  private exchange(
    input: ArrayBuffer,
    debug: boolean,
    outputBudget: number | undefined,
    sample: AbiMeasurement | null,
  ): ArrayBuffer {
    this.invocationStarted = false
    if (!debug && outputBudget !== undefined)
      return this.reservedExchange(input, outputBudget, sample)
    if (sample) sample.inputBytes = input.byteLength
    let start = sample ? performance.now() : 0
    const pointer = this.exports.alloc(input.byteLength) >>> 0
    if (sample) sample.allocMs = performance.now() - start
    if (pointer === 0)
      throw new BinaryProtocolError("limit", "WASM input allocation refused")
    let result: ArrayBuffer | undefined
    let released = false
    try {
      // alloc/invoke can grow memory. Never retain a pre-call view.
      const memory = this.exports.memory.buffer
      if (pointer > memory.byteLength - input.byteLength)
        throw new BinaryProtocolError("malformed", "WASM input bounds")
      if (sample) start = performance.now()
      new Uint8Array(memory, pointer, input.byteLength).set(
        new Uint8Array(input),
      )
      if (sample) sample.copyInMs = performance.now() - start
      if (sample) start = performance.now()
      this.invocationStarted = true
      const output =
        (debug
          ? this.exports.invoke_json_debug(pointer, input.byteLength)
          : this.exports.invoke(pointer, input.byteLength)) >>> 0
      if (sample) sample.invokeMs = performance.now() - start
      const length = this.exports.response_len() >>> 0,
        memoryAfter = this.exports.memory.buffer
      if (
        length > BINARY_LIMITS.bytes ||
        output > memoryAfter.byteLength - length ||
        (!debug && length < BINARY_HEADER_BYTES)
      )
        throw new BinaryProtocolError("malformed", "WASM response bounds")
      if (sample) sample.outputBytes = length
      if (sample) start = performance.now()
      result = new Uint8Array(memoryAfter, output, length).slice().buffer
      if (sample) sample.copyOutMs = performance.now() - start
    } finally {
      if (sample) start = performance.now()
      released = this.exports.dealloc(pointer, input.byteLength) === 1
      if (sample) sample.freeMs = performance.now() - start
    }
    if (!released)
      throw new BinaryProtocolError("internal", "WASM input lifetime violation")
    if (result === undefined)
      throw new BinaryProtocolError("internal", "WASM response missing")
    return result
  }
  /** The legacy JSON entry (invoke_json_debug) for engineJSON.ts's debugJSON.
   * Marks the session: later output budgets become data-dependent. */
  exchangeJSONDebug(
    input: ArrayBuffer,
    sample: AbiMeasurement | null,
  ): ArrayBuffer {
    this.debugUsed = true
    return this.exchange(input, true, undefined, sample)
  }
  // --- batch ---
  private exchangeBatch(
    records: BinaryCommand[],
    identity: Partial<Omit<BinaryIdentity, "sequence">>,
    materialize: false,
  ): ArrayBuffer
  private exchangeBatch(
    records: BinaryCommand[],
    identity: Partial<Omit<BinaryIdentity, "sequence">>,
    materialize: true,
  ): BinaryResult[]
  private exchangeBatch(
    records: BinaryCommand[],
    identity: Partial<Omit<BinaryIdentity, "sequence">>,
    materialize: boolean,
  ): ArrayBuffer | BinaryResult[] {
    const fields: BinaryIdentity = {
      sequence: this.sequence + 1,
      revision: identity.revision ?? 0,
      run: identity.run ?? 0,
      job: identity.job ?? null,
      engine: identity.engine ?? null,
    }
    const sample = this.onMeasurement ? emptyMeasurement() : null
    let start = sample ? performance.now() : 0
    const input = encodeBinaryMessage(
      { ...fields, kind: "commands", records },
      { receiver: "wasm" },
    )
    if (sample) sample.encodeMs = performance.now() - start
    // Encoding errors must not consume sequence. Allocation refusal also leaves
    // the session untouched; only invoke commits a structurally valid sequence.
    const previous = this.sequence
    this.sequence = fields.sequence
    let output: ArrayBuffer
    try {
      output = this.exchange(input, false, this.outputBudget(records), sample)
    } catch (error) {
      if (!this.invocationStarted && error instanceof BinaryProtocolError)
        this.sequence = previous
      throw error
    }
    if (sample) start = performance.now()
    // Both choices validate every record through the original shared codec.
    // Object callers materialize during that one validation pass.
    const decoded = materialize
      ? decodeBinaryMessage(output, { receiver: "wasm" })
      : null
    const message =
      decoded ?? inspectBinaryMessage(output, { receiver: "wasm" }).header
    if (sample) {
      sample.decodeMs = performance.now() - start
      this.onMeasurement?.(sample)
    }
    if (
      (message.kind !== "results" && message.kind !== "error") ||
      message.sequence !== fields.sequence ||
      message.revision !== fields.revision ||
      message.run !== fields.run ||
      message.job !== fields.job ||
      message.engine !== fields.engine
    )
      throw new BinaryProtocolError(
        "sequence",
        "WASM response identity mismatch",
      )
    if (message.kind === "error") {
      const error = decoded ?? decodeBinaryMessage(output, { receiver: "wasm" })
      if (error.kind !== "error") throw new Error("Expected native error")
      throw new BinaryProtocolError(
        error.records[0].code,
        error.records[0].message,
      )
    }
    if (decoded !== null) {
      if (decoded.kind !== "results")
        throw new BinaryProtocolError("internal", "Expected native results")
      return decoded.records
    }
    return output
  }
  /** Coarse ordered atomic operations; fully validate without event objects. */
  batchBuffer(
    records: BinaryCommand[],
    identity: Partial<Omit<BinaryIdentity, "sequence">> = {},
  ): ArrayBuffer {
    return this.exchangeBatch(records, identity, false)
  }
  /** Fully validate and materialize once; no prior inspect of the same packet. */
  batch(
    records: BinaryCommand[],
    identity: Partial<Omit<BinaryIdentity, "sequence">> = {},
  ): BinaryResult[] {
    return this.exchangeBatch(records, identity, true)
  }
  createEngine = (patch: PatchJSON, options: EngineOptions = {}): WasmEngine =>
    new WasmEngine(this, patch, options)
}

// === LOADER ===

let initializing: Promise<WasmRuntime> | undefined

/** Rejection is retained; consumers report worker failure, never render on the page. */
export const loadWasmRuntime = (): Promise<WasmRuntime> => {
  initializing ??= (async () => {
    const response = await fetch(new URL("./engine.wasm", import.meta.url))
    if (!response.ok) {
      throw new Error(`Sequencer WASM download failed (${response.status})`)
    }
    const { instance } = await WebAssembly.instantiate(
      await response.arrayBuffer(),
    )
    return new WasmRuntime(instance)
  })()
  return initializing
}
