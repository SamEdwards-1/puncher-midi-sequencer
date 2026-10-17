import {
  applyBinaryPatchChanges,
  BINARY_HEADER_BYTES,
  BINARY_LIMITS,
  BINARY_SCALAR_FIELDS,
  type BinaryCommand,
  type BinaryIdentity,
  BinaryProtocolError,
  type BinaryResult,
  type BinaryScalarField,
  decodeBinaryMessage,
  encodeBinaryMessage,
  inspectBinaryMessage,
} from "../binary"
import { createActions, RENDER_BUDGET } from "../engine/contract"
import type {
  EngineActions,
  EngineOptions,
  EngineRender,
  EngineSnapshot,
} from "../engine/Engine"
import type { EngineEvent } from "../engine/events"
import { modulationLookup } from "../entities/lookup"
import {
  modulatedVoice,
  modulationRange,
  rhythmVoice,
} from "../entities/modulation"
import {
  isRhythmSetting,
  presetDot,
  presetLoopBeats,
} from "../entities/rhythmModulation"
import type {
  EnvelopePointJSON,
  PatchJSON,
  StepIndex,
  VoiceIndex,
} from "../entities/types"

/**
 * The patch as the Rust engine takes it. That engine has no presets and no
 * Euclidean code, so what a voice's rhythm modulations draw is worked out
 * here, by the rules in rhythmModulation.ts, and handed over beside the
 * patch (model.rs Patch::rhythms and Patch::presets):
 * - `rhythms`, by voice then step: the dots and length the step's Euclidean
 *   values draw (rhythmVoice), null where it plays the voice as drawn.
 * - `presets`, by voice, null for a voice whose Preset isn't modulated: its
 *   CC; `dots`, by place in the modulation's range — the place a CC value
 *   stands for, as the engine reads any modulation — the voice's dots as
 *   that value draws them (presetDot), null for one that plays them as
 *   drawn; and `loops`, by step, how many beats from the step's start its
 *   envelope counts for (presetLoopBeats). The Rust engine reads the
 *   envelope where each dot starts, or at 0 past the loop, as presetTime.
 *   A custom preset's dots come from the patch's customPresets here, so
 *   Rust never sees those (serde leaves the unknown field behind).
 * A patch with no rhythm modulation goes as it is.
 */
export const enginePatch = (patch: PatchJSON): PatchJSON => {
  if (
    !patch.modulations.some(
      ({ target }) =>
        target.kind === "voice" && isRhythmSetting(target.setting),
    )
  ) {
    return patch
  }
  const lookup = modulationLookup(patch.modulations)
  const rhythms = patch.voices.map((own, voice) =>
    patch.steps.map((_, step) => {
      const drawn = rhythmVoice(patch, voice as VoiceIndex, step)
      return drawn === own
        ? null
        : { pattern: drawn.pattern, patternLength: drawn.patternLength }
    }),
  )
  const presets = patch.voices.map((own, voice) => {
    const modulation = lookup.presets[voice]
    if (modulation === undefined) {
      return null
    }
    return {
      cc: modulation.cc,
      dots: modulationRange(modulation).map((value) =>
        presetDot(own, value, 0, patch.customPresets) === null
          ? null
          : own.pattern.map((_, dot) =>
              presetDot(own, value, dot, patch.customPresets),
            ),
      ),
      loops: patch.steps.map((_, step) =>
        presetLoopBeats(modulatedVoice(patch, voice as VoiceIndex, step, 0)),
      ),
    }
  })
  return { ...patch, rhythms, presets } as PatchJSON
}

/** Lossless runtime sentinels; undefined fields retain JSON's omission semantics. */
export const encodeEngineJSON = (value: unknown): string =>
  JSON.stringify(value, function (key, value) {
    // Envelope identity uses JS object keys in snapshots. Keep String(id)
    // exactly, including negative and large schema-valid integers.
    if (key === "id" && Array.isArray(this.points)) return String(value)
    return typeof value === "number" && Number.isNaN(value)
      ? "#NaN"
      : value === Infinity
        ? "#Infinity"
        : value === -Infinity
          ? "#-Infinity"
          : value
  })
export const decodeEngineJSON = (text: string): unknown => {
  // Finite event batches need no recursive JS reviver per event/property.
  // Snapshots containing runtime sentinels use the lossless slow path.
  if (!text.includes('"#')) return JSON.parse(text)
  return JSON.parse(text, (_key, value) =>
    value === "#NaN"
      ? NaN
      : value === "#Infinity"
        ? Infinity
        : value === "#-Infinity"
          ? -Infinity
          : value,
  )
}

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
interface Status {
  position: number
  isStarted: boolean
  nextStepBeat: number
}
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
const emptyMeasurement = (): AbiMeasurement => ({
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

/** One module/session per worker; ordinary buffers cross the linear-memory boundary. */
export class WasmRuntime {
  private readonly exports: EngineExports
  private sequence = 0
  private invocationStarted = false
  private inputHighWater = 0
  private outputHighWater = 0
  private envelopeBound = 0
  private debugUsed = false
  readonly measureCalls: boolean
  lastMeasurement = emptyMeasurement()
  constructor(
    instance: WebAssembly.Instance,
    options: { measureCalls?: boolean } = {},
  ) {
    this.exports = instance.exports as EngineExports
    this.measureCalls = options.measureCalls === true
    if (this.exports.abi_version() !== 2)
      throw new Error("Unsupported sequencer WASM ABI")
  }
  private clock() {
    return this.measureCalls ? performance.now() : 0
  }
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
    // engine.rs: sequence tick <= envelopes+4; envelope tick <= envelopes;
    // voice tick <=11 (ratchet<=4); note-off tick <=1. Use 16+envelopes conservatively.
    // All fixed records, including headers/alignment, are <=40 bytes (status<=24).
    let count = 1
    for (const record of records) {
      let addition = 0
      if (record.kind === "render") {
        if (!Number.isSafeInteger(record.budget) || record.budget < 0)
          return undefined
        // Native rejects larger budgets before applying any commands (no clamp).
        if (record.budget > 4096) return 32768
        addition = record.budget * (16 + this.envelopeBound) + 1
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
  private reservedExchange(
    input: ArrayBuffer,
    outputBudget: number,
  ): ArrayBuffer {
    const sample = this.lastMeasurement
    sample.inputBytes = input.byteLength
    const page = (bytes: number) => Math.ceil(bytes / 65536) * 65536
    let start = this.clock()
    const status = this.exports.reserve_io(
      page(input.byteLength),
      page(outputBudget),
    )
    sample.allocMs = this.clock() - start
    if (status !== 0)
      throw new BinaryProtocolError(
        "limit",
        `WASM IO reserve refused (${status})`,
      )
    const pointer = this.exports.input_ptr() >>> 0
    const memory = this.exports.memory.buffer
    if (!pointer || pointer > memory.byteLength - input.byteLength)
      throw new BinaryProtocolError("malformed", "WASM input bounds")
    start = this.clock()
    new Uint8Array(memory, pointer, input.byteLength).set(new Uint8Array(input))
    sample.copyInMs = this.clock() - start
    this.inputHighWater = Math.max(this.inputHighWater, input.byteLength)
    start = this.clock()
    this.invocationStarted = true
    const invoked = this.exports.invoke_reserved(input.byteLength)
    sample.invokeMs = this.clock() - start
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
    sample.outputBytes = length
    this.outputHighWater = Math.max(this.outputHighWater, length)
    start = this.clock()
    const result = new Uint8Array(memoryAfter, output, length).slice().buffer
    sample.copyOutMs = this.clock() - start
    return result
  }
  private exchange(
    input: ArrayBuffer,
    debug = false,
    outputBudget?: number,
  ): ArrayBuffer {
    this.invocationStarted = false
    if (!debug && outputBudget !== undefined)
      return this.reservedExchange(input, outputBudget)
    const sample = this.lastMeasurement
    sample.inputBytes = input.byteLength
    let start = this.clock()
    const pointer = this.exports.alloc(input.byteLength) >>> 0
    sample.allocMs = this.clock() - start
    if (pointer === 0)
      throw new BinaryProtocolError("limit", "WASM input allocation refused")
    let result: ArrayBuffer | undefined
    let released = false
    try {
      // alloc/invoke can grow memory. Never retain a pre-call view.
      const memory = this.exports.memory.buffer
      if (pointer > memory.byteLength - input.byteLength)
        throw new BinaryProtocolError("malformed", "WASM input bounds")
      start = this.clock()
      new Uint8Array(memory, pointer, input.byteLength).set(
        new Uint8Array(input),
      )
      sample.copyInMs = this.clock() - start
      start = this.clock()
      this.invocationStarted = true
      const output =
        (debug
          ? this.exports.invoke_json_debug(pointer, input.byteLength)
          : this.exports.invoke(pointer, input.byteLength)) >>> 0
      sample.invokeMs = this.clock() - start
      const length = this.exports.response_len() >>> 0,
        memoryAfter = this.exports.memory.buffer
      if (
        length > BINARY_LIMITS.bytes ||
        output > memoryAfter.byteLength - length ||
        (!debug && length < BINARY_HEADER_BYTES)
      )
        throw new BinaryProtocolError("malformed", "WASM response bounds")
      sample.outputBytes = length
      start = this.clock()
      result = new Uint8Array(memoryAfter, output, length).slice().buffer
      sample.copyOutMs = this.clock() - start
    } finally {
      start = this.clock()
      released = this.exports.dealloc(pointer, input.byteLength) === 1
      sample.freeMs = this.clock() - start
    }
    if (!released)
      throw new BinaryProtocolError("internal", "WASM input lifetime violation")
    if (result === undefined)
      throw new BinaryProtocolError("internal", "WASM response missing")
    return result
  }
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
    this.lastMeasurement = emptyMeasurement()
    let start = this.clock()
    const input = encodeBinaryMessage(
      { ...fields, kind: "commands", records },
      { receiver: "wasm" },
    )
    this.lastMeasurement.encodeMs = this.clock() - start
    // Encoding errors must not consume sequence. Allocation refusal also leaves
    // the session untouched; only invoke commits a structurally valid sequence.
    const previous = this.sequence
    this.sequence = fields.sequence
    let output: ArrayBuffer
    try {
      output = this.exchange(input, false, this.outputBudget(records))
    } catch (error) {
      if (!this.invocationStarted && error instanceof BinaryProtocolError)
        this.sequence = previous
      throw error
    }
    start = this.clock()
    // Both choices validate every record through the original shared codec.
    // Object callers materialize during that one validation pass.
    const decoded = materialize
      ? decodeBinaryMessage(output, { receiver: "wasm" })
      : null
    const message =
      decoded ?? inspectBinaryMessage(output, { receiver: "wasm" }).header
    this.lastMeasurement.decodeMs = this.clock() - start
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
  /** Explicit diagnostic baseline only; never called by WasmEngine hot/cold paths. */
  debugJSON(request: unknown): unknown {
    this.debugUsed = true
    this.lastMeasurement = emptyMeasurement()
    let start = this.clock()
    const input = new TextEncoder().encode(encodeEngineJSON(request))
    this.lastMeasurement.encodeMs = this.clock() - start
    const output = this.exchange(input.slice().buffer, true)
    start = this.clock()
    const result = decodeEngineJSON(new TextDecoder().decode(output))
    this.lastMeasurement.decodeMs = this.clock() - start
    return result
  }
  get memoryBytes() {
    return this.exports.memory.buffer.byteLength
  }
  createEngine = (patch: PatchJSON, options: EngineOptions = {}): WasmEngine =>
    new WasmEngine(this, patch, options)
}

const scalarFields = new Set<string>(BINARY_SCALAR_FIELDS)
const booleanScalars = new Set<string>(["enabled", "syncVoices"])
const patchScalar = (
  patch: PatchJSON,
  voice: VoiceIndex | null,
  field: BinaryScalarField,
  value: number,
): PatchJSON => {
  const changed = booleanScalars.has(field) ? value !== 0 : value
  return voice === null
    ? { ...patch, [field]: changed }
    : {
        ...patch,
        voices: patch.voices.map((own, index) =>
          index === voice ? { ...own, [field]: changed } : own,
        ),
      }
}
const patchPoints = (
  patch: PatchJSON,
  step: number,
  id: number,
  points: EnvelopePointJSON[],
): PatchJSON => ({
  ...patch,
  steps: patch.steps.map((own, index) =>
    index === step
      ? {
          ...own,
          envelopes: own.envelopes.map((envelope) =>
            String(envelope.id) === String(id)
              ? { ...envelope, points }
              : envelope,
          ),
        }
      : own,
  ),
})
const rhythmExpanded = (patch: PatchJSON) =>
  Object.hasOwn(patch, "rhythms") ||
  Object.hasOwn(patch, "presets") ||
  patch.modulations.some(
    ({ target }) => target.kind === "voice" && isRhythmSetting(target.setting),
  )

/** Resident facade; hot controls/render/status/snapshots never serialize JSON. */
export class WasmEngine {
  private readonly id: number
  private revision = 0
  private status: Status = { position: 0, isStarted: false, nextStepBeat: 0 }
  private disposed = false
  private synced: readonly (boolean | number)[] = []
  actions: EngineActions
  selectedVoice: VoiceIndex
  accentAmount: number
  constructor(
    private readonly wasm: WasmRuntime,
    private patch: PatchJSON,
    options: EngineOptions = {},
  ) {
    this.actions = structuredClone(options.from?.actions ?? createActions())
    this.selectedVoice = options.from?.selectedVoice ?? 0
    this.accentAmount = options.accentAmount ?? 20
    const records = wasm.batch([
      { kind: "runtimeCreate", patch: enginePatch(patch), options },
    ])
    const created = records.find((record) => record.kind === "created")
    if (created?.kind !== "created")
      throw new Error("WASM create response missing")
    this.id = created.engine
    this.accept(records)
  }
  private accept(records: BinaryResult[]) {
    for (const record of records)
      if (record.kind === "status")
        this.status = {
          position: record.position,
          isStarted: record.isStarted,
          nextStepBeat: record.nextStepBeat,
        }
  }
  private controls(): BinaryCommand[] {
    const next = [
      this.actions.hold,
      this.actions.sync,
      this.actions.flip,
      this.actions.transpose,
      this.selectedVoice,
      this.accentAmount,
    ]
    return next.every((value, index) => Object.is(value, this.synced[index]))
      ? []
      : [
          {
            kind: "controls",
            actions: { ...this.actions },
            selectedVoice: this.selectedVoice,
            accentAmount: this.accentAmount,
          },
        ]
  }
  private validateBatch(commands: BinaryCommand[]): void {
    if (this.disposed) throw new Error("Sequencer engine was disposed")
    if (
      commands.some(
        (command) =>
          command.kind === "create" || command.kind === "runtimeCreate",
      )
    )
      throw new BinaryProtocolError(
        "engine",
        "Create through WasmRuntime, not a resident facade",
      )
  }
  private commitBatch(commands: BinaryCommand[], revision: number): void {
    for (const command of commands)
      switch (command.kind) {
        case "controls":
          this.actions = { ...this.actions, ...command.actions }
          if (command.selectedVoice !== undefined)
            this.selectedVoice = command.selectedVoice
          if (command.accentAmount !== undefined)
            this.accentAmount = command.accentAmount
          this.synced =
            command.selectedVoice !== undefined &&
            command.accentAmount !== undefined &&
            command.actions !== undefined &&
            ["hold", "sync", "flip", "transpose"].every(
              (key) =>
                command.actions?.[key as keyof EngineActions] !== undefined,
            )
              ? [
                  this.actions.hold,
                  this.actions.sync,
                  this.actions.flip,
                  this.actions.transpose,
                  this.selectedVoice,
                  this.accentAmount,
                ]
              : []
          break
        case "runtimePatch":
        case "patch":
          this.patch = command.patch
          break
        case "patchDelta":
          this.patch = applyBinaryPatchChanges(this.patch, command.changes)
          break
        case "savedScalarPatch":
        case "scalarPatch":
          this.patch = patchScalar(
            this.patch,
            command.voice,
            command.field,
            command.value,
          )
          break
        case "envelopePoints":
          this.patch = patchPoints(
            this.patch,
            command.step,
            command.envelopeId,
            command.points,
          )
          break
        case "restore":
          this.actions = structuredClone(command.snapshot.actions)
          this.selectedVoice = command.snapshot.selectedVoice
          this.synced = []
          break
        case "dispose":
          this.disposed = true
          break
      }
    this.revision = revision
  }
  /** Runtime already validates the whole native packet. Read only its fixed
   * terminal status here, without another event/snapshot object decode. */
  private bufferStatus(
    buffer: ArrayBuffer,
    revision: number,
    disposed: boolean,
  ): Status | null {
    const view = new DataView(buffer)
    if (
      view.byteLength < BINARY_HEADER_BYTES ||
      view.getUint32(8, true) !== view.byteLength ||
      view.getUint16(6, true) !== 2 ||
      view.getFloat64(24, true) !== revision ||
      view.getFloat64(32, true) !== 0 ||
      view.getFloat64(40, true) !== -1 ||
      view.getFloat64(48, true) !== this.id
    )
      throw new BinaryProtocolError(
        "sequence",
        "Resident raw response identity mismatch",
      )
    let offset = BINARY_HEADER_BYTES,
      status: Status | null = null
    const count = view.getUint32(12, true)
    if (count > BINARY_LIMITS.records)
      throw new BinaryProtocolError("limit", "Resident result count")
    for (let i = 0; i < count; i++) {
      if (offset > view.byteLength - 8)
        throw new BinaryProtocolError("malformed", "Resident result prefix")
      const tag = view.getUint16(offset, true),
        length = view.getUint32(offset + 4, true),
        payload = offset + 8
      const end = payload + length,
        aligned = end + ((8 - (end % 8)) % 8)
      if (aligned > view.byteLength)
        throw new BinaryProtocolError("malformed", "Resident result bounds")
      if (tag === 40) {
        if (
          status !== null ||
          length !== 10 ||
          i !== count - 1 ||
          view.getUint8(payload) > 63 ||
          view.getUint8(payload + 1) > 1
        )
          throw new BinaryProtocolError("malformed", "Resident terminal status")
        status = {
          position: view.getUint8(payload),
          isStarted: view.getUint8(payload + 1) === 1,
          nextStepBeat: view.getFloat64(payload + 2, true),
        }
      }
      offset = aligned
    }
    if (
      offset !== view.byteLength ||
      (disposed ? status !== null : status === null)
    )
      throw new BinaryProtocolError(
        "malformed",
        "Resident status missing or misplaced",
      )
    return status
  }
  /** The full codec already validates fields; retain raw terminal semantics. */
  private recordsStatus(
    records: BinaryResult[],
    disposed: boolean,
  ): Status | null {
    let status: Status | null = null
    for (const [index, record] of records.entries()) {
      if (record.kind !== "status") continue
      if (status !== null || index !== records.length - 1 || disposed)
        throw new BinaryProtocolError("malformed", "Resident terminal status")
      status = {
        position: record.position,
        isStarted: record.isStarted,
        nextStepBeat: record.nextStepBeat,
      }
    }
    if (!disposed && status === null)
      throw new BinaryProtocolError(
        "malformed",
        "Resident status missing or misplaced",
      )
    return status
  }
  private executeBatch(
    commands: BinaryCommand[],
    revision: number,
    raw: true,
  ): ArrayBuffer
  private executeBatch(
    commands: BinaryCommand[],
    revision: number,
    raw: false,
  ): BinaryResult[]
  private executeBatch(
    commands: BinaryCommand[],
    revision: number,
    raw: boolean,
  ): ArrayBuffer | BinaryResult[] {
    this.validateBatch(commands)
    // Native headers alone do not mutate resident revision. Preserve an empty barrier.
    const native =
      commands.length === 0 && revision !== this.revision
        ? [{ kind: "controls" } as const]
        : commands
    const disposed = commands.some((command) => command.kind === "dispose")
    let result: ArrayBuffer | BinaryResult[]
    let status: Status | null
    if (raw) {
      const buffer = this.wasm.batchBuffer(native, {
        engine: this.id,
        revision,
      })
      status = this.bufferStatus(buffer, revision, disposed)
      result = buffer
    } else {
      const records = this.wasm.batch(native, { engine: this.id, revision })
      const start = this.wasm.measureCalls ? performance.now() : 0
      status = this.recordsStatus(records, disposed)
      if (this.wasm.measureCalls)
        this.wasm.lastMeasurement.decodeMs += performance.now() - start
      result = records
    }
    // Neither representation can publish facade changes before complete success.
    this.commitBatch(commands, revision)
    if (status !== null) this.status = status
    return result
  }
  /** Owned raw operations for worker egress; no event/snapshot object decode. */
  applyBatchBuffer(
    commands: BinaryCommand[],
    revision = this.revision,
  ): ArrayBuffer {
    return this.executeBatch(commands, revision, true)
  }
  /** Object convenience facade, sharing admission, terminal checks and commit. */
  applyBatch(
    commands: BinaryCommand[],
    revision = this.revision,
  ): BinaryResult[] {
    return this.executeBatch(commands, revision, false)
  }
  get position(): StepIndex {
    return this.status.position
  }
  get isStarted() {
    return this.status.isStarted
  }
  get nextStepBeat() {
    return this.status.nextStepBeat
  }
  getPatch() {
    return this.patch
  }
  private incremental(next: PatchJSON): BinaryCommand[] | null {
    const old = this.patch,
      commands: BinaryCommand[] = []
    const addScalar = (
      voice: VoiceIndex | null,
      field: string,
      value: unknown,
    ) => {
      if (typeof value !== "number" && typeof value !== "boolean") return false
      if (
        voice === null
          ? !["transposeAmt", "size", "syncVoices", "maxNotesPerStep"].includes(
              field,
            )
          : ![
              "gate",
              "velocity",
              "transposeAmt",
              "enabled",
              "channel",
              "program",
              "patternLength",
            ].includes(field)
      )
        return false
      if (field === "patternLength" && rhythmExpanded(old)) return false
      commands.push({
        kind: "scalarPatch",
        baseRevision: 0,
        voice,
        field: field as BinaryScalarField,
        value: typeof value === "boolean" ? Number(value) : value,
      })
      return true
    }
    for (const key of new Set([...Object.keys(old), ...Object.keys(next)])) {
      if (
        key === "voices" ||
        key === "steps" ||
        key === "name" ||
        key === "tempo"
      )
        continue
      if (
        !Object.is(old[key as keyof PatchJSON], next[key as keyof PatchJSON]) &&
        (!scalarFields.has(key) ||
          !addScalar(null, key, next[key as keyof PatchJSON]))
      )
        return null
    }
    if (next.voices.length !== 4 || next.steps.length !== 64) return null
    for (let index = 0; index < 4; index++) {
      const a = old.voices[index],
        b = next.voices[index]
      if (a === b) continue
      for (const key of new Set([...Object.keys(a), ...Object.keys(b)]))
        if (
          !Object.is(a[key as keyof typeof a], b[key as keyof typeof b]) &&
          !addScalar(index as VoiceIndex, key, b[key as keyof typeof b])
        )
          return null
    }
    for (let index = 0; index < 64; index++) {
      const a = old.steps[index],
        b = next.steps[index]
      if (a === b) continue
      if (
        a.notes !== b.notes ||
        a.jump !== b.jump ||
        a.state !== b.state ||
        a.envelopes.length !== b.envelopes.length
      )
        return null
      for (let envelope = 0; envelope < a.envelopes.length; envelope++) {
        const own = a.envelopes[envelope],
          changed = b.envelopes[envelope]
        if (
          !Object.is(own.id, changed.id) ||
          own.cc !== changed.cc ||
          own.channel !== changed.channel ||
          own.shape !== changed.shape
        )
          return null
        if (own.points !== changed.points) {
          if (
            rhythmExpanded(old) ||
            a.envelopes.filter((e) => String(e.id) === String(own.id))
              .length !== 1 ||
            changed.points.some(
              (point) =>
                !Number.isInteger(point.value) ||
                point.value < 0 ||
                point.value > 127 ||
                point.time > 64,
            )
          )
            return null
          commands.push({
            kind: "envelopePoints",
            baseRevision: 0,
            step: index,
            envelopeId: own.id,
            points: changed.points,
          })
        }
      }
    }
    return commands
  }
  setPatch(patch: PatchJSON): void {
    const commands = this.incremental(patch),
      revision = this.revision + 1
    if (commands !== null) {
      let base = this.revision
      for (const command of commands) {
        if (command.kind === "scalarPatch" || command.kind === "envelopePoints")
          command.baseRevision = base
        base = revision
      }
      this.applyBatch(
        commands.length > 0 ? commands : [{ kind: "controls" }],
        revision,
      )
    } else
      this.applyBatch(
        [{ kind: "runtimePatch", patch: enginePatch(patch) }],
        revision,
      )
    this.patch = patch
  }
  setActions(actions: Partial<EngineActions>): void {
    const next = { ...this.actions, ...actions }
    this.applyBatch([
      {
        kind: "controls",
        actions: next,
        selectedVoice: this.selectedVoice,
        accentAmount: this.accentAmount,
      },
    ])
  }
  queueStep(step: StepIndex | null): void {
    this.applyBatch([{ kind: "queue", step }])
  }
  start(beat = 0, from: StepIndex | null = null): void {
    this.applyBatch([...this.controls(), { kind: "start", beat, from }])
  }
  stop(beat: number): EngineEvent[] {
    return this.applyBatch([{ kind: "stop", beat }]).flatMap((record) =>
      record.kind === "event" ? [record.event] : [],
    )
  }
  snapshot(): EngineSnapshot {
    const record = this.applyBatch([
      ...this.controls(),
      { kind: "snapshot" },
    ]).find((record) => record.kind === "snapshot")
    if (record?.kind !== "snapshot")
      throw new Error("WASM snapshot response missing")
    return record.snapshot
  }
  restore(snapshot: EngineSnapshot): void {
    this.applyBatch([{ kind: "restore", snapshot }])
  }
  render(beat: number, budget = RENDER_BUDGET): EngineRender {
    const maximum =
      Number.isNaN(budget) || budget === Infinity
        ? Infinity
        : Math.max(0, Math.ceil(budget))
    const events: EngineEvent[] = []
    let spent = 0
    for (;;) {
      const records = this.applyBatch([
        ...this.controls(),
        { kind: "render", beat, budget: Math.min(4096, maximum - spent) },
      ])
      const result = records.find((record) => record.kind === "rendered")
      if (result?.kind !== "rendered")
        throw new Error("WASM render response missing")
      for (const record of records)
        if (record.kind === "event") events.push(record.event)
      spent += result.spent
      if (events.length > BINARY_LIMITS.records)
        throw new BinaryProtocolError(
          "limit",
          "Materialized render event limit; consume bounded batches",
        )
      if (result.done || spent >= maximum)
        return { events, done: result.done, beat: result.beat, spent }
      // BINARY_ABI.md promises only that a zero budget may finish with no
      // work, not that a positive budget always advances. Without this guard a
      // native reply of done:false, spent:0 spins this thread forever (#370).
      if (result.spent === 0)
        throw new BinaryProtocolError(
          "internal",
          "Native render made no progress",
        )
    }
  }
  dispose(): void {
    if (!this.disposed) {
      this.applyBatch([{ kind: "dispose" }])
      this.wasm.releaseIO()
    }
  }
}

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
