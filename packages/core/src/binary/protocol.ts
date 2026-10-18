// MSQB v1 message codec: header read/write, the framed-record walk and the
// public entry points (`inspectBinaryMessage`, `decodeBinaryMessage`,
// `encodeBinaryMessage`, `BinaryTransferWindow`). Invariants (PROTOCOL.md):
// little-endian, 64-byte header, records 8-aligned from the packet start,
// the WHOLE packet validated before any consumer or engine sees a record.
// Error codes: "malformed" is a protocol violation, "limit" a size cap only
// (#371; fixtures/malformed-v1.json pins the mapping against Rust). The
// Rust twin is engine-wasm/src/binary/mod.rs; BINARY_ABI.md owns receivers.
import {
  type BinaryReceiver,
  checkReceiver,
  readRecord,
  recordDefinition,
  writeRecord,
} from "./records"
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

// === HEADER LAYOUT (#380) ===
// Byte offsets of the 64-byte MSQB header, little-endian (PROTOCOL.md "Header",
// BINARY_ABI.md). Named once here; `readHeader`, `encodeBinaryMessage`,
// `WasmEngine.bufferStatus` and the app's identity peeks all index through
// them. The Rust side (`engine-wasm/src/binary/mod.rs`) mirrors the same
// numbers, so a change here is a protocol version bump, not a refactor.
export const HEADER_OFFSET = Object.freeze({
  magic: 0, // u32 "MSQB"
  version: 4, // u16 BINARY_VERSION
  kind: 6, // u16 group: 1 commands, 2 results, 3 error
  byteLength: 8, // u32 whole message, header included
  count: 12, // u32 record count
  sequence: 16, // f64 safe integers; -1 encodes null for job/engine
  revision: 24,
  run: 32,
  job: 40,
  engine: 48,
  reserved: 56, // two u32 zeros
})
/** Each record starts `u16 tag, u16 flags (0), u32 payload length`. */
export const RECORD_PREFIX_BYTES = 8
/** Record payloads are zero-padded so the next prefix starts 8-aligned. */
export const RECORD_ALIGN_BYTES = 8

const headerView = (buffer: BinarySource | DataView): DataView => {
  let view: DataView
  try {
    view =
      buffer instanceof DataView
        ? buffer
        : buffer instanceof Uint8Array
          ? new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength)
          : new DataView(buffer)
  } catch {
    // The DataView constructor throws a TypeError on a detached buffer;
    // callers catch the protocol error, not the engine's.
    return malformed("Missing binary header or detached buffer")
  }
  if (view.byteLength < BINARY_HEADER_BYTES)
    malformed("Missing binary header or detached buffer")
  return view
}
const nullableAt = (view: DataView, offset: number): number | null => {
  const value = view.getFloat64(offset, true)
  return value === -1 ? null : value
}
/**
 * Reads the header fields without validating them, for cheap identity peeks
 * (`kind` is undefined for an unknown group). Only the length is checked:
 * callers reject or drop on the fields and then run `inspectBinaryMessage`
 * before trusting any record.
 */
export const peekBinaryHeader = (
  buffer: BinarySource | DataView,
): Omit<BinaryHeader, "kind"> & { kind: BinaryHeader["kind"] | undefined } => {
  const view = headerView(buffer)
  return {
    kind: groups[view.getUint16(HEADER_OFFSET.kind, true)] || undefined,
    byteLength: view.getUint32(HEADER_OFFSET.byteLength, true),
    count: view.getUint32(HEADER_OFFSET.count, true),
    sequence: view.getFloat64(HEADER_OFFSET.sequence, true),
    revision: view.getFloat64(HEADER_OFFSET.revision, true),
    run: view.getFloat64(HEADER_OFFSET.run, true),
    job: nullableAt(view, HEADER_OFFSET.job),
    engine: nullableAt(view, HEADER_OFFSET.engine),
  }
}
export interface BinaryRecordSpan {
  tag: number
  /** Payload byte length, without prefix or padding. */
  length: number
  /** Offset of the first payload byte. */
  payload: number
  /** Offset just past the payload. */
  end: number
  /** Offset of the next record's prefix (end rounded up to 8). */
  next: number
}
/**
 * The prefix/padding arithmetic of one record at `offset`, bounds-checked
 * against the view. Flags are not checked: callers walk views that
 * `inspectBinaryMessage` or the runtime validated already.
 */
export const recordSpan = (
  view: DataView,
  offset: number,
): BinaryRecordSpan => {
  if (offset > view.byteLength - RECORD_PREFIX_BYTES)
    throw new BinaryProtocolError("malformed", "Binary record prefix")
  const tag = view.getUint16(offset, true),
    length = view.getUint32(offset + 4, true),
    payload = offset + RECORD_PREFIX_BYTES,
    end = payload + length,
    next =
      end +
      ((RECORD_ALIGN_BYTES - (end % RECORD_ALIGN_BYTES)) % RECORD_ALIGN_BYTES)
  if (next > view.byteLength)
    throw new BinaryProtocolError("malformed", "Binary record bounds")
  return { tag, length, payload, end, next }
}
export type { BinaryReceiver }
export interface BinaryCodecOptions {
  receiver?: BinaryReceiver
  /** Encode only: expected output size, e.g. the previous message's byteLength. */
  capacityHint?: number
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
/** Validates every header field; leaves the reader at the first record. */
const readHeader = (reader: Reader): BinaryHeader => {
  reader.need(BINARY_HEADER_BYTES)
  const view = reader.view
  if (view.getUint32(HEADER_OFFSET.magic, true) !== MAGIC)
    malformed("Invalid binary magic")
  if (view.getUint16(HEADER_OFFSET.version, true) !== BINARY_VERSION)
    throw new BinaryProtocolError(
      "version",
      "Unsupported binary protocol version",
    )
  const peeked = peekBinaryHeader(view),
    kind = peeked.kind
  if (!kind) malformed("Unknown binary message kind")
  const byteLength = peeked.byteLength,
    count = bounded(peeked.count, BINARY_LIMITS.records)
  if (
    byteLength !== reader.bytes.byteLength ||
    count > Math.floor((byteLength - BINARY_HEADER_BYTES) / RECORD_PREFIX_BYTES)
  )
    malformed("Inconsistent binary header lengths")
  const sequence = identity(peeked.sequence),
    revision = identity(peeked.revision),
    run = identity(peeked.run)
  const job = nullableIdentity(view.getFloat64(HEADER_OFFSET.job, true)),
    engine = nullableIdentity(view.getFloat64(HEADER_OFFSET.engine, true))
  if (
    view.getUint32(HEADER_OFFSET.reserved, true) !== 0 ||
    view.getUint32(HEADER_OFFSET.reserved + 4, true) !== 0
  )
    malformed("Nonzero binary header reserved fields")
  if (kind === "error" && count !== 1)
    malformed("A binary error needs one record")
  reader.offset = BINARY_HEADER_BYTES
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
    checkReceiver(recordDefinition(tag, group), receiver)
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
  return new InspectedMessage(bytes, Object.freeze(header))
}

/**
 * A fully validated message. Only `inspectBinaryMessage` creates one, so a
 * view can never wrap bytes that skipped validation (#388).
 */
export interface BinaryMessageView {
  readonly header: BinaryHeader
  /**
   * Streaming access for hot consumers; no EngineEvent/command object graph.
   * Walks record boundaries only: payloads were validated at inspection and
   * are not re-decoded here (#377). The caller owns the source and must not
   * mutate it while the view is in use (PROTOCOL.md); a detached source throws.
   */
  forEachRecord(
    visitor: (record: BinaryRecordView, index: number) => void,
  ): void
}

class InspectedMessage implements BinaryMessageView {
  constructor(
    private readonly bytes: Uint8Array,
    readonly header: BinaryHeader,
  ) {}
  forEachRecord(
    visitor: (record: BinaryRecordView, index: number) => void,
  ): void {
    const bytes = bytesOf(this.bytes)
    if (bytes.byteLength !== this.header.byteLength)
      malformed("Binary source changed after inspection")
    const reader = new Reader(bytes)
    reader.offset = BINARY_HEADER_BYTES
    const group = groupOf(this.header.kind)
    for (let index = 0; index < this.header.count; index++) {
      const tag = reader.u16()
      reader.offset += 2 // flags, zero at inspection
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
      reader.offset +=
        (RECORD_ALIGN_BYTES - (reader.offset % RECORD_ALIGN_BYTES)) %
        RECORD_ALIGN_BYTES
    }
  }
}

export const decodeBinaryRecord = (
  view: BinaryRecordView,
  options: BinaryCodecOptions = {},
) => {
  checkReceiver(
    recordDefinition(view.tag, view.group),
    options.receiver ?? "worker",
  )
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

/**
 * Returns a fresh, exact-size, independently transferable buffer.
 *
 * Message layout (PROTOCOL.md; offsets in HEADER_OFFSET, all little-endian):
 *
 *   header  := magic u32 "MSQB" | version u16 | kind u16 (group)
 *            | byteLength u32 | count u32
 *            | sequence f64 | revision f64 | run f64 | job f64 | engine f64
 *            | reserved u32 u32 (zero)                       — 64 bytes
 *   record  := tag u16 | flags u16 (zero) | length u32 | payload[length]
 *            | pad to 8 bytes (zero)                           — see recordSpan
 *   message := header | record × count
 *
 * job and engine write -1 for null; every other identity is a safe integer.
 * byteLength is patched in after the records are written.
 */
export const encodeBinaryMessage = (
  message: BinaryMessage,
  options: BinaryCodecOptions = {},
): ArrayBuffer => {
  const writer = new Writer(options.capacityHint)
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
  const receiver = options.receiver ?? "worker"
  for (const record of message.records)
    writeRecord(writer, record, group, budget, receiver)
  writer.lengthAt(HEADER_OFFSET.byteLength, writer.offset)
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
