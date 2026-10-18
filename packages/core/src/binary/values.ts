// Byte-level primitives of the v1 codec: the growing `Writer`, the bounded
// `Reader`, the UTF-16 string codec, the key dictionary (`BINARY_KEYS`) and
// the cold-value tree codec (`writeValue`/`readValue`). Limits are
// BINARY_LIMITS; exceeding one throws "limit", any other fault "malformed"
// (#371). Strings are UTF-16 code units, lone surrogates included, so the
// wire round-trips any JS string. The Rust twins are value.rs/keys.rs and
// `read_value_at`/`write_value` in mod.rs; the tag legend is above writeValue.
import { BINARY_LIMITS, BinaryProtocolError } from "./types"

export function malformed(message: string): never {
  throw new BinaryProtocolError("malformed", message)
}
export function limit(message: string): never {
  throw new BinaryProtocolError("limit", message)
}
export const bounded = (count: number, maximum: number): number => {
  if (!Number.isInteger(count) || count < 0 || count > maximum)
    return limit("Binary allocation limit exceeded")
  return count
}

const WRITER_MIN_CAPACITY = 256
/** Grow only within the protocol ceiling; returned buffers never alias the builder. */
export class Writer {
  private buffer: ArrayBuffer
  private view: DataView
  offset = 0
  /**
   * `capacityHint` is advisory: a caller that knows the previous message size
   * passes it so a dense patch does not grow through ~15 doublings and copies.
   * It is clamped to [256, BINARY_LIMITS.bytes] and never affects the output.
   */
  constructor(capacityHint?: number) {
    const hint =
      capacityHint !== undefined && Number.isFinite(capacityHint)
        ? Math.min(
            BINARY_LIMITS.bytes,
            Math.max(WRITER_MIN_CAPACITY, capacityHint),
          )
        : WRITER_MIN_CAPACITY
    this.buffer = new ArrayBuffer(Math.floor(hint))
    this.view = new DataView(this.buffer)
  }
  private need(bytes: number) {
    const end = this.offset + bytes
    bounded(end, BINARY_LIMITS.bytes)
    if (end <= this.buffer.byteLength) return
    const next = new ArrayBuffer(
      Math.min(BINARY_LIMITS.bytes, Math.max(end, this.buffer.byteLength * 2)),
    )
    new Uint8Array(next).set(new Uint8Array(this.buffer))
    this.buffer = next
    this.view = new DataView(next)
  }
  u8(value: number) {
    this.need(1)
    this.view.setUint8(this.offset, value)
    this.offset++
  }
  u16(value: number) {
    this.need(2)
    this.view.setUint16(this.offset, value, true)
    this.offset += 2
  }
  u32(value: number) {
    this.need(4)
    this.view.setUint32(this.offset, value, true)
    this.offset += 4
  }
  private floatAt(offset: number, value: number) {
    if (Number.isNaN(value)) {
      this.view.setUint32(offset, 0, true)
      this.view.setUint32(offset + 4, 0x7ff80000, true)
    } else this.view.setFloat64(offset, value, true)
  }
  f64(value: number) {
    this.need(8)
    this.floatAt(this.offset, value)
    this.offset += 8
  }
  /** A recursive numeric atom has one tag and one float, reserved together. */
  numberValue(value: number) {
    this.need(9)
    this.view.setUint8(this.offset, 3)
    this.floatAt(this.offset + 1, value)
    this.offset += 9
  }
  raw(value: Uint8Array) {
    try {
      new DataView(value.buffer, value.byteOffset, value.byteLength)
    } catch {
      malformed("Detached binary byte value")
    }
    this.need(value.byteLength)
    new Uint8Array(this.buffer, this.offset, value.byteLength).set(value)
    this.offset += value.byteLength
  }
  lengthAt(offset: number, value: number) {
    this.view.setUint32(offset, value, true)
  }
  align() {
    while (this.offset % 8) this.u8(0)
  }
  finish(): ArrayBuffer {
    return this.buffer.slice(0, this.offset)
  }
}

export class Reader {
  readonly view: DataView
  offset = 0
  constructor(readonly bytes: Uint8Array) {
    try {
      this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    } catch {
      malformed("Detached binary record")
    }
  }
  get remaining() {
    return this.bytes.byteLength - this.offset
  }
  need(length: number) {
    if (!Number.isInteger(length) || length < 0 || length > this.remaining)
      malformed("Truncated binary payload")
  }
  u8() {
    this.need(1)
    return this.view.getUint8(this.offset++)
  }
  u16() {
    this.need(2)
    const v = this.view.getUint16(this.offset, true)
    this.offset += 2
    return v
  }
  u32() {
    this.need(4)
    const v = this.view.getUint32(this.offset, true)
    this.offset += 4
    return v
  }
  f64() {
    this.need(8)
    const v = this.view.getFloat64(this.offset, true)
    this.offset += 8
    return v
  }
  raw(length: number) {
    this.need(length)
    const v = this.bytes.subarray(this.offset, this.offset + length)
    this.offset += length
    return v
  }
  end() {
    if (this.remaining !== 0) malformed("Unexpected trailing binary data")
  }
}

// Indices (1-based) are frozen for v1. Zero means a literal UTF-16LE key.
export const BINARY_KEYS = Object.freeze([
  "accentAmount",
  "actions",
  "activeNote",
  "anchorBeat",
  "anchorTime",
  "articulation",
  "beat",
  "budget",
  "cc",
  "ccs",
  "channel",
  "condition",
  "conditionCounts",
  "cursor",
  "customPresets",
  "dest",
  "direction",
  "directionState",
  "dot",
  "dots",
  "enabled",
  "end",
  "envelope",
  "envelopes",
  "fit",
  "flip",
  "forward",
  "from",
  "gate",
  "hold",
  "id",
  "index",
  "jump",
  "jumpCounts",
  "kind",
  "lastIndex",
  "lastNote",
  "lastPlayed",
  "layout",
  "lengthBeats",
  "longStep",
  "lookaheadMs",
  "loop",
  "loops",
  "max",
  "maxNotesPerStep",
  "min",
  "mode",
  "modOuts",
  "modulationCCs",
  "modulations",
  "n",
  "name",
  "navigationDirection",
  "nextBeat",
  "nextSeqBeat",
  "normal",
  "note",
  "notes",
  "now",
  "offBeat",
  "on",
  "options",
  "order",
  "pace",
  "passes",
  "patch",
  "pattern",
  "patternIndex",
  "patternLength",
  "pendingFirstStep",
  "points",
  "position",
  "presets",
  "probability",
  "program",
  "queued",
  "ratchet",
  "rhythms",
  "rng",
  "rule",
  "runtime",
  "scale",
  "seed",
  "selectedVoice",
  "sent",
  "seqBeat",
  "setting",
  "shape",
  "size",
  "smoothing",
  "snapshot",
  "source",
  "start",
  "startBeat",
  "started",
  "state",
  "step",
  "steps",
  "sync",
  "syncVoices",
  "target",
  "tempo",
  "time",
  "to",
  "tonic",
  "transpose",
  "transposeAmt",
  "transposeFit",
  "value",
  "velocity",
  "velocityOffset",
  "version",
  "voice",
  "voices",
  "accent",
] as const)
const keyIds = new Map<string, number>(
  BINARY_KEYS.map((key, i) => [key, i + 1]),
)
const forbidden = new Set(["__proto__", "prototype", "constructor"])

const writeString = (writer: Writer, value: string) => {
  bounded(value.length * 2, BINARY_LIMITS.stringBytes)
  writer.u32(value.length)
  for (let i = 0; i < value.length; i++) writer.u16(value.charCodeAt(i))
}
const readString = (reader: Reader) => {
  const length = reader.u32()
  bounded(length * 2, BINARY_LIMITS.stringBytes)
  reader.need(length * 2)
  // Chunks avoid a large spread/call stack, and retain lone UTF-16 surrogates.
  let result = ""
  for (let i = 0; i < length; i += 4096) {
    const chunk: number[] = []
    for (let j = i; j < Math.min(i + 4096, length); j++)
      chunk.push(reader.u16())
    result += String.fromCharCode(...chunk)
  }
  return result
}

export class ValueBudget {
  private items = 0
  take(count = 1) {
    this.items += count
    bounded(this.items, BINARY_LIMITS.items)
  }
}

// === COLD VALUE TAGS (frozen for v1; Rust `wire::value_tag`) ===
//   0 null            5 array   := u32 count, then each value
//   1 false           6 object  := u32 count, then per entry u16 key id
//   2 true                         (1-based into BINARY_KEYS, 0 = inline
//   3 number := f64                 string key), then the value
//   4 string := u32 code units,   7 bytes   := u32 length, raw bytes
//              UTF-16 LE          8 undefined
// Object keys are written sorted by code unit and the reader rejects any
// other order, a duplicate, or __proto__/prototype/constructor.
/** Cold data only. Hot records never visit this recursive representation. */
export const writeValue = (
  writer: Writer,
  value: unknown,
  budget: ValueBudget,
  depth = 0,
): void => {
  bounded(depth, BINARY_LIMITS.depth)
  budget.take()
  if (value === null) {
    writer.u8(0)
    return
  }
  if (value === false) {
    writer.u8(1)
    return
  }
  if (value === true) {
    writer.u8(2)
    return
  }
  if (typeof value === "number") {
    writer.numberValue(value)
    return
  }
  if (typeof value === "string") {
    writer.u8(4)
    writeString(writer, value)
    return
  }
  if (value === undefined) {
    writer.u8(8)
    return
  }
  if (value instanceof Uint8Array) {
    writer.u8(7)
    writer.u32(value.byteLength)
    writer.raw(value)
    return
  }
  if (Array.isArray(value)) {
    bounded(value.length, BINARY_LIMITS.items)
    writer.u8(5)
    writer.u32(value.length)
    for (const item of value) writeValue(writer, item, budget, depth + 1)
    return
  }
  if (typeof value !== "object") malformed("Unsupported binary value")
  const prototype = Object.getPrototypeOf(value)
  if (prototype !== Object.prototype && prototype !== null)
    malformed("Unsupported binary value")
  const object = value as Record<string, unknown>
  const keys = Object.keys(object)
  // Envelope leaves commonly arrive in canonical order. Avoid a sort for each
  // point while retaining the same UTF-16 ordering for arbitrary input keys.
  for (let i = 1; i < keys.length; i++)
    if (keys[i] < keys[i - 1]) {
      keys.sort()
      break
    }
  bounded(keys.length, BINARY_LIMITS.items)
  writer.u8(6)
  writer.u32(keys.length)
  for (const key of keys) {
    if (forbidden.has(key)) malformed("Forbidden binary object key")
    const id = keyIds.get(key) ?? 0
    writer.u16(id)
    if (id === 0) writeString(writer, key)
    writeValue(writer, object[key], budget, depth + 1)
  }
}
export const readValue = (
  reader: Reader,
  budget: ValueBudget,
  depth = 0,
): unknown => {
  bounded(depth, BINARY_LIMITS.depth)
  budget.take()
  const tag = reader.u8()
  switch (tag) {
    case 0:
      return null
    case 1:
      return false
    case 2:
      return true
    case 3:
      return reader.f64()
    case 4:
      return readString(reader)
    case 5: {
      const length = bounded(reader.u32(), BINARY_LIMITS.items)
      // At least one tag per item. Check before allocating.
      reader.need(length)
      const result: unknown[] = []
      for (let i = 0; i < length; i++)
        result.push(readValue(reader, budget, depth + 1))
      return result
    }
    case 6: {
      const length = bounded(reader.u32(), BINARY_LIMITS.items)
      reader.need(length * 3)
      const result: Record<string, unknown> = {}
      let previous: string | undefined
      for (let i = 0; i < length; i++) {
        const id = reader.u16()
        const key = id === 0 ? readString(reader) : BINARY_KEYS[id - 1]
        if (
          key === undefined ||
          forbidden.has(key) ||
          (previous !== undefined && key <= previous)
        )
          malformed("Invalid, duplicate or unordered binary key")
        previous = key
        result[key] = readValue(reader, budget, depth + 1)
      }
      return result
    }
    case 7:
      return reader.raw(bounded(reader.u32(), BINARY_LIMITS.bytes)).slice()
    case 8:
      return undefined
    default:
      return malformed("Unknown binary value tag")
  }
}
