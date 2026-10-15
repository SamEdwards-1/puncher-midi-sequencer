import { readRecord, recordDefinition, writeRecord } from "./records"
import {
  BINARY_HEADER_BYTES,
  BINARY_LIMITS,
  BINARY_VERSION,
  type BinaryIdentity,
  type BinaryMessage,
  BinaryProtocolError,
} from "./types"
import { identity } from "./validate"
import { bounded, malformed, Reader, ValueBudget, Writer } from "./values"

const MAGIC = 0x4251534d // "MSQB"
const groups = ["", "commands", "results", "error"] as const
export type BinaryReceiver = "worker" | "wasm"
export interface BinaryCodecOptions {
  receiver?: BinaryReceiver
}
const assertReceiver = (
  kind: string,
  group: number,
  receiver: BinaryReceiver,
) => {
  if (group !== 1) return
  if (
    receiver === "worker" &&
    ["runtimeCreate", "runtimePatch", "scalarPatch"].includes(kind)
  )
    malformed("WASM-only record rejected by worker receiver")
  if (
    receiver === "wasm" &&
    ![
      "create",
      "patch",
      "runtimeCreate",
      "runtimePatch",
      "controls",
      "queue",
      "start",
      "stop",
      "render",
      "snapshot",
      "restore",
      "dispose",
      "envelopePoints",
      "scalarPatch",
      "savedScalarPatch",
      "patchDelta",
    ].includes(kind)
  )
    malformed("Worker-only record rejected by WASM receiver")
}
export type BinarySource = ArrayBuffer | Uint8Array
export interface BinaryHeader extends BinaryIdentity {
  kind: "commands" | "results" | "error"
  count: number
  byteLength: number
}
export interface BinaryRecordView {
  tag: number
  group: number
  /** Borrowed payload only, with no prefix or padding. Valid until ownership changes. */
  payload: DataView
}
const bytesOf = (
  source: BinarySource,
  minimumBytes = BINARY_HEADER_BYTES,
): Uint8Array => {
  try {
    const bytes = source instanceof Uint8Array ? source : new Uint8Array(source)
    if (
      !(bytes.buffer instanceof ArrayBuffer) ||
      (bytes.buffer as ArrayBuffer & { resizable?: boolean }).resizable
    )
      malformed("Shared or resizable binary buffers are unsupported")
    // Also detects detached views, whose byteLength is otherwise zero.
    new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    bounded(bytes.byteLength, BINARY_LIMITS.bytes)
    if (bytes.byteLength < minimumBytes)
      malformed("Missing binary header or detached buffer")
    return bytes
  } catch (error) {
    if (error instanceof BinaryProtocolError) throw error
    return malformed("Detached or invalid binary buffer")
  }
}
const nullableIdentity = (value: number) =>
  value === -1 ? null : identity(value)
const readHeader = (reader: Reader): BinaryHeader => {
  if (reader.u32() !== MAGIC) malformed("Invalid binary magic")
  if (reader.u16() !== BINARY_VERSION)
    throw new BinaryProtocolError(
      "version",
      "Unsupported binary protocol version",
    )
  const group = reader.u16(),
    kind = groups[group]
  if (!kind) malformed("Unknown binary message kind")
  const byteLength = reader.u32(),
    count = bounded(reader.u32(), BINARY_LIMITS.records)
  if (
    byteLength !== reader.bytes.byteLength ||
    count > Math.floor((byteLength - BINARY_HEADER_BYTES) / 8)
  )
    malformed("Inconsistent binary header lengths")
  const sequence = identity(reader.f64()),
    revision = identity(reader.f64()),
    run = identity(reader.f64())
  const job = nullableIdentity(reader.f64()),
    engine = nullableIdentity(reader.f64())
  if (reader.u32() !== 0 || reader.u32() !== 0)
    malformed("Nonzero binary header reserved fields")
  if (kind === "error" && count !== 1)
    malformed("A binary error needs one record")
  return { kind, count, byteLength, sequence, revision, run, job, engine }
}
const groupOf = (kind: BinaryHeader["kind"]) => groups.indexOf(kind)

const walk = (
  bytes: Uint8Array,
  materialize: boolean,
  receiver: BinaryReceiver = "worker",
): { header: BinaryHeader; records: unknown[] } => {
  const reader = new Reader(bytes)
  const header = readHeader(reader)
  const group = groupOf(header.kind)
  const budget = new ValueBudget()
  budget.take(header.count)
  const records: unknown[] = []
  for (let i = 0; i < header.count; i++) {
    const tag = reader.u16()
    assertReceiver(recordDefinition(tag, group).kind, group, receiver)
    if (reader.u16() !== 0) malformed("Unsupported binary record flags")
    const length = reader.u32()
    bounded(length, BINARY_LIMITS.bytes)
    const payload = reader.raw(length)
    const record = readRecord(
      new Reader(payload),
      tag,
      group,
      budget,
      materialize,
    )
    if (materialize) records.push(record)
    while (reader.offset % 8)
      if (reader.u8() !== 0) malformed("Nonzero binary alignment padding")
  }
  reader.end()
  return { header, records }
}

/** Validates the WHOLE message before any consumer callback or engine mutation. */
export const inspectBinaryMessage = (
  source: BinarySource,
  options: BinaryCodecOptions = {},
): BinaryMessageView => {
  const bytes = bytesOf(source)
  const { header } = walk(bytes, false, options.receiver)
  return new BinaryMessageView(
    bytes,
    Object.freeze(header),
    options.receiver ?? "worker",
  )
}

export class BinaryMessageView {
  constructor(
    private readonly bytes: Uint8Array,
    readonly header: BinaryHeader,
    private readonly receiver: BinaryReceiver = "worker",
  ) {}
  /** Streaming access for hot consumers; no EngineEvent/command object graph. */
  forEachRecord(
    visitor: (record: BinaryRecordView, index: number) => void,
  ): void {
    // Revalidate in case an owner modified the source since inspection.
    const validated = walk(bytesOf(this.bytes), false, this.receiver).header
    for (const key of Object.keys(validated) as (keyof BinaryHeader)[])
      if (validated[key] !== this.header[key])
        malformed("Binary header changed after inspection")
    const reader = new Reader(this.bytes)
    reader.raw(BINARY_HEADER_BYTES)
    const group = groupOf(this.header.kind)
    const receiver = this.receiver
    for (let index = 0; index < this.header.count; index++) {
      const tag = reader.u16()
      assertReceiver(recordDefinition(tag, group).kind, group, receiver)
      reader.u16()
      const payload = reader.raw(reader.u32())
      visitor(
        {
          tag,
          group,
          payload: new DataView(
            payload.buffer,
            payload.byteOffset,
            payload.byteLength,
          ),
        },
        index,
      )
      reader.raw((8 - (reader.offset % 8)) % 8)
    }
  }
}

export const decodeBinaryRecord = (
  view: BinaryRecordView,
  options: BinaryCodecOptions = {},
) => {
  assertReceiver(
    recordDefinition(view.tag, view.group).kind,
    view.group,
    options.receiver ?? "worker",
  )
  recordDefinition(view.tag, view.group)
  let bytes: Uint8Array
  try {
    bytes = bytesOf(
      new Uint8Array(
        view.payload.buffer,
        view.payload.byteOffset,
        view.payload.byteLength,
      ),
      0,
    )
  } catch (error) {
    if (error instanceof BinaryProtocolError) throw error
    return malformed("Detached or invalid binary record view")
  }
  return readRecord(
    new Reader(bytes),
    view.tag,
    view.group,
    new ValueBudget(),
    true,
  )
}

/** Convenience adapter for existing object-based engine APIs. Decoded bytes own copies. */
export const decodeBinaryMessage = (
  source: BinarySource,
  options: BinaryCodecOptions = {},
): BinaryMessage => {
  const { header, records } = walk(bytesOf(source), true, options.receiver)
  const { count: _count, byteLength: _length, ...fields } = header
  return { ...fields, records } as BinaryMessage
}

/** Returns a fresh, exact-size, independently transferable buffer. */
export const encodeBinaryMessage = (
  message: BinaryMessage,
  options: BinaryCodecOptions = {},
): ArrayBuffer => {
  const writer = new Writer()
  const group = groupOf(message.kind)
  if (group < 1) malformed("Unknown binary message kind")
  const count = bounded(message.records.length, BINARY_LIMITS.records)
  if (message.kind === "error" && count !== 1)
    malformed("A binary error needs one record")
  writer.u32(MAGIC)
  writer.u16(BINARY_VERSION)
  writer.u16(group)
  writer.u32(0)
  writer.u32(count)
  writer.f64(identity(message.sequence))
  writer.f64(identity(message.revision))
  writer.f64(identity(message.run))
  writer.f64(message.job === null ? -1 : identity(message.job))
  writer.f64(message.engine === null ? -1 : identity(message.engine))
  writer.u32(0)
  writer.u32(0)
  const budget = new ValueBudget()
  budget.take(count)
  for (const record of message.records) {
    assertReceiver(record.kind, group, options.receiver ?? "worker")
    writeRecord(writer, record, group, budget)
  }
  writer.lengthAt(8, writer.offset)
  return writer.finish()
}

/** Credit accounting survives postMessage detachment: retain lengths, never buffers. */
export class BinaryTransferWindow {
  private readonly pending = new Map<
    number,
    { identity: BinaryIdentity; bytes: number }
  >()
  private bytes = 0
  get inFlight() {
    return this.pending.size
  }
  get byteLength() {
    return this.bytes
  }
  acquire(header: BinaryHeader): boolean {
    identity(header.sequence)
    identity(header.revision)
    identity(header.run)
    if (header.job !== null) identity(header.job)
    if (header.engine !== null) identity(header.engine)
    bounded(header.byteLength, BINARY_LIMITS.bytes)
    if (header.byteLength < BINARY_HEADER_BYTES || header.byteLength % 8 !== 0)
      malformed("Invalid transfer credit length")
    if (this.pending.has(header.sequence))
      throw new BinaryProtocolError(
        "sequence",
        "Duplicate binary sequence in flight",
      )
    if (
      this.pending.size >= BINARY_LIMITS.inFlight ||
      this.bytes + header.byteLength > BINARY_LIMITS.queuedBytes
    )
      return false
    this.pending.set(header.sequence, {
      identity: { ...header },
      bytes: header.byteLength,
    })
    this.bytes += header.byteLength
    return true
  }
  release(reply: BinaryIdentity): boolean {
    const pending = this.pending.get(reply.sequence)
    if (
      !pending ||
      pending.identity.revision !== reply.revision ||
      pending.identity.run !== reply.run ||
      pending.identity.job !== reply.job ||
      pending.identity.engine !== reply.engine
    )
      return false
    this.pending.delete(reply.sequence)
    this.bytes -= pending.bytes
    return true
  }
  reset(): void {
    this.pending.clear()
    this.bytes = 0
  }
}
