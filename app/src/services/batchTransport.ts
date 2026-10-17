import {
  BINARY_LIMITS,
  type BinaryCommand,
  type BinaryIdentity,
  type BinaryResult,
  decodeBinaryMessage,
  type EngineEvent,
  encodeBinaryMessage,
  type NoteCollision,
  type PatchJSON,
  type StepDot,
  type StepNote,
} from "@midiseq/core"

import {
  applyValidatedPatchCommand,
  deltaCommands,
  diffPatch,
  isPatchCommand,
  PatchBaseMismatch,
} from "./patchDelta"

export type BatchOperation = Extract<
  BinaryCommand,
  { kind: "preview" | "export" }
>
/** What a sender takes: the patch travels in its own argument, never here.
 * Distributed over the union so each kind keeps its own required fields. */
export type BatchRequest = BatchOperation extends infer T
  ? T extends BatchOperation
    ? Omit<T, "patch">
    : never
  : never
export const BATCH_CHUNK = 256

/** Called after admission/coalescing, never for displaced queued patches. */
export class BatchPatchSender {
  private patch: PatchJSON | null = null
  private sequence = 0
  private revision = 0
  encode(
    job: number,
    revision: number,
    patch: PatchJSON,
    operation: BatchRequest,
  ) {
    const prepared = this.prepare(job, revision, patch, operation)
    prepared.commit()
    return prepared.buffer
  }
  prepare(
    job: number,
    revision: number,
    patch: PatchJSON,
    operation: BatchRequest,
  ) {
    const records: BinaryCommand[] = []
    if (patch !== this.patch) {
      const delta = this.patch ? diffPatch(this.patch, patch) : null
      if (!delta) records.push({ kind: "patch", patch })
      else if (delta.changes.length)
        records.push(...deltaCommands(delta, this.revision, revision))
    }
    // The patch argument is the sole source of patch identity for every job kind.
    records.push(operation)
    const sequence = ++this.sequence
    const identity: BinaryIdentity = {
      sequence,
      revision,
      run: 0,
      job,
      engine: null,
    }
    const buffer = encodeBinaryMessage({
      kind: "commands",
      ...identity,
      records,
    })
    return {
      buffer,
      // Encoding validates these fields. Reading them never rescans the cold payload.
      identity: Object.freeze(identity),
      commit: () => {
        if (this.sequence !== sequence) return
        this.patch = patch
        this.revision = revision
      },
    }
  }
}

/** One ordered worker owner; validation completes before updating its resident patch. */
export class BatchPatchReceiver {
  private patch: PatchJSON | null = null
  private sequence = 0
  private revision = 0
  accept(buffer: ArrayBuffer) {
    const packet = decodeBinaryMessage(buffer)
    if (
      packet.kind !== "commands" ||
      packet.job === null ||
      packet.engine !== null ||
      packet.run !== 0
    )
      throw new Error("Invalid batch request identity")
    if (packet.sequence <= this.sequence)
      throw new Error("Invalid batch request sequence")
    let patch = this.patch
    let revision = this.revision
    let operation: BatchOperation | undefined
    for (const record of packet.records) {
      if (record.kind === "patch" && operation === undefined) {
        patch = record.patch
        revision = packet.revision
      } else if (isPatchCommand(record) && operation === undefined) {
        if (!patch)
          throw new Error("Batch patch revision mismatch; cold resync required")
        let next: PatchJSON
        try {
          next = applyValidatedPatchCommand(patch, revision, record)
        } catch (error) {
          if (!(error instanceof PatchBaseMismatch)) throw error
          throw new Error(
            error.reason === "envelope"
              ? "Batch envelope identity mismatch; cold resync required"
              : "Batch patch revision mismatch; cold resync required",
          )
        }
        if (diffPatch(patch, next) === null)
          throw new Error("Batch patch requires cold resync")
        patch = next
        revision = packet.revision
      } else if (
        (record.kind === "preview" || record.kind === "export") &&
        operation === undefined
      ) {
        // Senders never put a patch on the operation (BatchRequest); the
        // resident patch is the only one a job runs against.
        operation = record
      } else throw new Error("Unexpected batch request record")
    }
    if (!patch || !operation)
      throw new Error("Batch request missing patch or operation")
    if (
      operation.kind === "preview" &&
      (operation.mode === "round"
        ? !operation.from
        : operation.step === undefined)
    )
      throw new Error("Incomplete batch preview")
    this.patch = patch
    this.sequence = packet.sequence
    this.revision = packet.revision
    const { kind: _kind, records: _records, ...identity } = packet
    return { patch, operation, identity: { ...identity, job: packet.job } }
  }
}

export const continueBatch = (identity: BinaryIdentity, run: number) =>
  encodeBinaryMessage({
    ...identity,
    run,
    kind: "commands",
    records: [{ kind: "continue", budget: BATCH_CHUNK }],
  })

/** A worker holds at most one unacknowledged metadata chunk. */
export class BatchResultStream {
  private run = 0
  private finished = false
  private nextRecord: IteratorResult<BinaryResult>
  constructor(
    private readonly identity: BinaryIdentity,
    private readonly records: Iterator<BinaryResult>,
    private readonly voiceDots: number[],
    private readonly ms: number,
  ) {
    this.nextRecord = records.next()
  }
  /** The run the next continuation must carry; the only run counter for a stream. */
  get nextRun() {
    return this.run
  }
  next(run: number) {
    if (this.finished) throw new Error("Batch stream finished")
    if (run !== this.run) throw new Error("Invalid batch continuation")
    const records: BinaryResult[] = []
    while (!this.nextRecord.done && records.length < BATCH_CHUNK) {
      records.push(this.nextRecord.value)
      this.nextRecord = this.records.next()
    }
    const done = this.nextRecord.done === true
    records.push({
      kind: "previewStatus",
      done,
      voiceDots: done ? this.voiceDots : [0, 0, 0, 0],
      ms: done ? this.ms : 0,
    })
    const buffer = encodeBinaryMessage({
      ...this.identity,
      run,
      kind: "results",
      records,
    })
    this.finished = done
    this.run++
    return { buffer, done }
  }
}

/**
 * The code of a worker's error reply, or null for any other packet (or one
 * that cannot be decoded). Clients ask after `BatchResultReader.accept` has
 * thrown, to tell an "engine" error (the worker is intact) from the rest.
 */
export const workerErrorCode = (packet: ArrayBuffer) => {
  try {
    const message = decodeBinaryMessage(packet)
    return message.kind === "error" ? (message.records[0]?.code ?? null) : null
  } catch {
    return null
  }
}

/** The reason a client keeps and logs for whatever a worker path threw. */
export const reasonOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error)

/** UI adapters materialize only the bounded metadata the existing views consume. */
export class BatchResultReader {
  readonly notes: StepNote[] = []
  readonly dots: StepDot[] = []
  readonly collisions: NoteCollision[] = []
  readonly events: EngineEvent[] = []
  readonly pieces: Uint8Array[] = []
  voiceDots: number[] = []
  ms = 0
  private count = 0
  private bytes = 0
  private run = 0
  private done = false
  constructor(
    readonly identity: BinaryIdentity,
    private readonly mode: "preview" | "events" | "midi",
  ) {}
  get nextRun() {
    return this.run
  }
  accept(buffer: ArrayBuffer) {
    const packet = decodeBinaryMessage(buffer)
    if (
      this.done ||
      packet.sequence !== this.identity.sequence ||
      packet.revision !== this.identity.revision ||
      packet.job !== this.identity.job ||
      packet.engine !== this.identity.engine ||
      packet.run !== this.run
    )
      throw new Error("Invalid batch reply identity")
    if (packet.kind === "error") throw new Error(packet.records[0].message)
    if (packet.kind !== "results") throw new Error("Invalid batch reply kind")
    const last = packet.records.at(-1)
    if (last?.kind !== "previewStatus")
      throw new Error("Batch reply missing status")
    if (
      packet.records.length > BATCH_CHUNK + 1 ||
      this.count + packet.records.length > BINARY_LIMITS.records ||
      this.bytes + buffer.byteLength > BINARY_LIMITS.bytes
    )
      throw new Error("Batch result limit exceeded")
    // Domain validation is transactional: records land in locals and reach the
    // public arrays only once the whole packet matched this reader's mode, so a
    // valid early note cannot escape a packet with a late foreign record.
    const notes: StepNote[] = [],
      dots: StepDot[] = [],
      collisions: NoteCollision[] = [],
      events: EngineEvent[] = [],
      pieces: Uint8Array[] = []
    for (const record of packet.records.slice(0, -1)) {
      if (record.kind === "previewNote" && this.mode === "preview")
        notes.push(record.note)
      else if (record.kind === "previewDot" && this.mode === "preview")
        dots.push(record.dot)
      else if (record.kind === "collision" && this.mode === "preview")
        collisions.push(record.collision)
      else if (record.kind === "event" && this.mode === "events")
        events.push(record.event)
      else if (record.kind === "bytes" && this.mode === "midi")
        pieces.push(record.bytes)
      else throw new Error("Unexpected batch result record")
    }
    this.notes.push(...notes)
    this.dots.push(...dots)
    this.collisions.push(...collisions)
    this.events.push(...events)
    this.pieces.push(...pieces)
    this.count += packet.records.length
    this.bytes += buffer.byteLength
    this.run++
    this.done = last.done
    this.voiceDots = last.voiceDots
    this.ms = last.ms
    return this.done
  }
  midiBytes() {
    const result = new Uint8Array(
      this.pieces.reduce((size, bytes) => size + bytes.byteLength, 0),
    )
    let offset = 0
    for (const bytes of this.pieces) {
      result.set(bytes, offset)
      offset += bytes.byteLength
    }
    return result
  }
}
