/**
 * The resident facade over one native engine handle: an EngineLike whose hot
 * controls/render/status/snapshot paths never serialize JSON. The ABI
 * exchange is WasmRuntime.ts; the patch the engine takes is enginePatch.ts;
 * the setPatch diff is incrementalPatch.ts (#381). Create engines through
 * `WasmRuntime.createEngine`, never with `new` from outside this package.
 */
import {
  ACTION_KEYS,
  applyBinaryPatchCommand,
  BINARY_HEADER_BYTES,
  BINARY_LIMITS,
  type BinaryCommand,
  BinaryProtocolError,
  type BinaryResult,
  peekBinaryHeader,
  recordSpan,
} from "../binary"
import { createActions, RENDER_BUDGET } from "../engine/contract"
import type {
  EngineActions,
  EngineLike,
  EngineOptions,
  EngineRender,
  EngineSnapshot,
} from "../engine/Engine"
import type { EngineEvent } from "../engine/events"
import type { PatchJSON, StepIndex, VoiceIndex } from "../entities/types"
import { enginePatch } from "./enginePatch"
import { incrementalCommands } from "./incrementalPatch"
import type { WasmRuntime } from "./WasmRuntime"

interface Status {
  position: number
  isStarted: boolean
  nextStepBeat: number
}

/** One render plus terminal status must fit the native result reservation.
 * Dense patches need smaller work chunks even for a short time horizon. */
export const maxWasmRenderBudget = (patch: PatchJSON): number => {
  const envelopes = patch.steps.reduce(
    (maximum, step) => Math.max(maximum, step.envelopes.length),
    0,
  )
  return Math.max(
    1,
    Math.min(
      RENDER_BUDGET,
      Math.floor((BINARY_LIMITS.records - 2) / Math.max(envelopes + 4, 11)),
    ),
  )
}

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
            ACTION_KEYS.every((key) => command.actions?.[key] !== undefined)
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
        case "restore":
          this.actions = structuredClone(command.snapshot.actions)
          this.selectedVoice = command.snapshot.selectedVoice
          this.synced = []
          break
        case "dispose":
          this.disposed = true
          break
        default:
          // The one patch-command applier shared with the app (#379); other
          // kinds return the same patch reference.
          this.patch = applyBinaryPatchCommand(this.patch, command)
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
    // exchangeBatch sent run 0 and job null (-1 on the wire), so the reply
    // must echo them with this engine's id and the committed revision.
    const header =
      view.byteLength >= BINARY_HEADER_BYTES ? peekBinaryHeader(view) : null
    if (
      header === null ||
      header.byteLength !== view.byteLength ||
      header.kind !== "results" ||
      header.revision !== revision ||
      header.run !== 0 ||
      header.job !== null ||
      header.engine !== this.id
    )
      throw new BinaryProtocolError(
        "sequence",
        "Resident raw response identity mismatch",
      )
    let offset = BINARY_HEADER_BYTES,
      status: Status | null = null
    const count = header.count
    if (count > BINARY_LIMITS.records)
      throw new BinaryProtocolError("limit", "Resident result count")
    for (let i = 0; i < count; i++) {
      const { tag, length, payload, next: aligned } = recordSpan(view, offset)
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
      status = this.recordsStatus(records, disposed)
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
  setPatch(patch: PatchJSON): void {
    const commands = incrementalCommands(this.patch, patch),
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
  /** Work cap for a native batch containing one render and terminal status. */
  get maxRenderBudget(): number {
    return maxWasmRenderBudget(this.patch)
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
        {
          kind: "render",
          beat,
          budget: Math.min(this.maxRenderBudget, maximum - spent),
        },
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

/** Narrow an engine to the resident facade instead of probing for methods. */
export const isWasmEngine = (engine: EngineLike): engine is WasmEngine =>
  engine instanceof WasmEngine
