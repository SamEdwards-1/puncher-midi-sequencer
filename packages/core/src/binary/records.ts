// The v1 record table: every tag's kind, group, receiver and fixed-field
// layout, plus `writeRecord`/`readRecord`, which encode a fixed record from
// its definition and a cold record through values.ts. Field checks here are
// the TS half of the shared domain; validate.ts holds the value checks and
// the Rust `fixed`/`command` readers must admit exactly the same bytes
// (golden.test.ts and the Rust golden test hold both to fixtures/v1.json).
// Tags, groups and field order are frozen for v1: see the note on
// `definitions`. PROTOCOL.md is the reference; BINARY_ABI.md the receivers.
import {
  ACTION_KEYS,
  BINARY_ERRORS,
  BINARY_LIMITS,
  BINARY_SCALAR_FIELDS,
  type BinaryCommand,
  type BinaryErrorRecord,
  type BinaryResult,
} from "./types"
import * as v from "./validate"
import {
  bounded,
  malformed,
  Reader,
  readValue,
  ValueBudget,
  Writer,
  writeValue,
} from "./values"

type WireRecord = BinaryCommand | BinaryResult | BinaryErrorRecord
type Check = (value: unknown) => unknown
type FieldType =
  | "u8"
  | "u32"
  | "f64"
  | "bool"
  | "step?"
  | "f64?"
  | "dots"
  | readonly (string | number)[]
type Field = readonly [string, FieldType, Check?]
/** Who may receive a command: the TS worker, the Rust/WASM runtime, or both. */
export type BinaryReceiver = "worker" | "wasm"
type Definition = {
  tag: number
  kind: string
  group: number
  fields?: readonly Field[]
  nested?: string
  cold?: boolean
  event?: string
  /**
   * Set only on commands that exactly one receiver accepts; undefined admits
   * both. Results and errors flow to every receiver, so they never set it.
   */
  only?: BinaryReceiver
}
const finite: Field = ["beat", "f64", v.finite]
const voice: Field = ["voice", "u8", v.voice]
const channel: Field = ["channel", "u8", v.channel]
const budget: Field = ["budget", "u32"]
const amount = (value: unknown) => {
  const result = v.finite(value)
  if (result < 0) malformed("Negative duration")
  return result
}
/**
 * The byte that encodes null where a u8 carries an optional step or voice
 * (`step?` fields, the scalar records' voice). Rust: `wire::NULL_U8`.
 */
export const NULL_U8 = 255
// === TAG TABLE (frozen for v1) ===
// Tag numbers, groups and payload field order are the wire contract: they
// must equal Rust `wire::tag` and `group_tag` (engine-wasm/src/binary), and
// fixtures/v1.json pins the bytes. Commands are 1..=23, results 32..=50, the
// error record 63; 24..=31, 38..=39 and 51..=62 are unassigned on purpose
// (room for each group) and both decoders reject them. Adding a tag is a
// protocol change: new fixture vectors, PROTOCOL.md and the Rust table too.
const definitions: Definition[] = [
  { tag: 19, kind: "runtimeCreate", group: 1, only: "wasm", cold: true },
  { tag: 20, kind: "runtimePatch", group: 1, only: "wasm", cold: true },
  { tag: 21, kind: "scalarPatch", group: 1, only: "wasm" },
  { tag: 22, kind: "savedScalarPatch", group: 1 },
  { tag: 23, kind: "patchDelta", group: 1, cold: true },
  { tag: 1, kind: "create", group: 1, cold: true },
  { tag: 2, kind: "patch", group: 1, cold: true },
  { tag: 3, kind: "controls", group: 1 },
  { tag: 4, kind: "queue", group: 1, fields: [["step", "step?"]] },
  { tag: 5, kind: "start", group: 1, fields: [finite, ["from", "step?"]] },
  { tag: 6, kind: "pause", group: 1, only: "worker", fields: [] },
  { tag: 7, kind: "resume", group: 1, only: "worker", fields: [] },
  { tag: 8, kind: "stop", group: 1, fields: [finite] },
  { tag: 9, kind: "render", group: 1, fields: [["beat", "f64"], budget] },
  {
    tag: 10,
    kind: "window",
    group: 1,
    only: "worker",
    fields: [
      ["now", "f64", v.finite],
      ["anchorTime", "f64", v.finite],
      ["anchorBeat", "f64", v.finite],
      [
        "tempo",
        "f64",
        (value) => {
          const n = v.finite(value)
          if (n <= 0) malformed("Invalid tempo")
          return n
        },
      ],
      ["lookaheadMs", "f64", amount],
      budget,
    ],
  },
  { tag: 11, kind: "snapshot", group: 1, fields: [] },
  { tag: 12, kind: "restore", group: 1, cold: true },
  { tag: 13, kind: "dispose", group: 1, fields: [] },
  { tag: 14, kind: "preview", group: 1, only: "worker", cold: true },
  { tag: 15, kind: "export", group: 1, only: "worker", cold: true },
  { tag: 16, kind: "continue", group: 1, only: "worker", fields: [budget] },
  { tag: 17, kind: "cancel", group: 1, only: "worker", fields: [] },
  { tag: 18, kind: "envelopePoints", group: 1 },
  {
    tag: 32,
    kind: "event",
    event: "noteOn",
    group: 2,
    fields: [
      finite,
      voice,
      ["note", "f64", v.finite],
      ["velocity", "f64", v.finite],
      channel,
    ],
  },
  {
    tag: 33,
    kind: "event",
    event: "noteOff",
    group: 2,
    fields: [finite, voice, ["note", "f64", v.finite], channel],
  },
  {
    tag: 34,
    kind: "event",
    event: "program",
    group: 2,
    fields: [finite, voice, channel, ["program", "u8", v.midi]],
  },
  {
    tag: 35,
    kind: "event",
    event: "cc",
    group: 2,
    fields: [
      finite,
      ["cc", "u8", v.midi],
      ["value", "f64", v.finite],
      channel,
      ["output", ["all", 0, 1, 2, 3]],
      ["source", ["step", "modulation", "mod"]],
    ],
  },
  {
    tag: 36,
    kind: "event",
    event: "step",
    group: 2,
    fields: [
      finite,
      ["position", "u8", v.step],
      ["step", "u8", v.step],
      ["voiceDots", "dots"],
    ],
  },
  {
    tag: 37,
    kind: "event",
    event: "dot",
    group: 2,
    fields: [finite, voice, ["dot", "u32"]],
  },
  {
    tag: 40,
    kind: "status",
    group: 2,
    fields: [
      ["position", "u8", v.step],
      ["isStarted", "bool"],
      ["nextStepBeat", "f64"],
    ],
  },
  {
    tag: 41,
    kind: "rendered",
    group: 2,
    fields: [
      ["done", "bool"],
      ["beat", "f64"],
      ["spent", "u32"],
      ["toBeat", "f64?"],
      ["ms", "f64?", amount],
    ],
  },
  { tag: 42, kind: "snapshot", group: 2, cold: true },
  { tag: 43, kind: "round", group: 2, cold: true },
  {
    tag: 44,
    kind: "previewNote",
    nested: "note",
    group: 2,
    fields: [
      voice,
      ["note", "f64", v.finite],
      ["velocity", "f64", v.finite],
      ["dot", "u32"],
      ["start", "f64", v.finite],
      ["end", "f64", v.finite],
    ],
  },
  {
    tag: 45,
    kind: "previewDot",
    nested: "dot",
    group: 2,
    fields: [voice, ["dot", "u32"], ["start", "f64", v.finite]],
  },
  { tag: 46, kind: "collision", group: 2 },
  {
    tag: 47,
    kind: "previewStatus",
    group: 2,
    fields: [
      ["done", "bool"],
      ["voiceDots", "dots"],
      ["ms", "f64", amount],
    ],
  },
  { tag: 48, kind: "bytes", group: 2 },
  {
    tag: 49,
    kind: "ready",
    group: 2,
    fields: [
      ["backend", ["typescript", "wasm"]],
      ["ms", "f64", amount],
    ],
  },
  {
    tag: 50,
    kind: "created",
    group: 2,
    fields: [["engine", "f64", v.identity]],
  },
  { tag: 63, kind: "error", group: 3 },
]
const byTag = new Map(
  definitions.map((definition) => [definition.tag, definition]),
)
// Encode lookup: kind first (a Map hit, no key string allocated per record),
// then a scan of at most a handful of same-kind definitions for group/event.
const byKind = new Map<string, Definition[]>()
for (const definition of definitions) {
  const list = byKind.get(definition.kind)
  if (list === undefined) byKind.set(definition.kind, [definition])
  else list.push(definition)
}
const writeDefinition = (
  group: number,
  kind: unknown,
  event: unknown,
): Definition | undefined => {
  const list = typeof kind === "string" ? byKind.get(kind) : undefined
  if (list === undefined) return undefined
  for (const definition of list)
    if (definition.group === group && definition.event === event)
      return definition
  return undefined
}
export const recordDefinition = (tag: number, group: number): Definition => {
  const definition = byTag.get(tag)
  if (definition === undefined || definition.group !== group)
    malformed("Unknown or misplaced binary record")
  return definition
}
/** Rejects a command the given receiver never accepts; results always pass. */
export const checkReceiver = (
  definition: Definition,
  receiver: BinaryReceiver,
): void => {
  if (definition.only === undefined || definition.only === receiver) return
  malformed(
    definition.only === "wasm"
      ? "WASM-only record rejected by worker receiver"
      : "Worker-only record rejected by WASM receiver",
  )
}

const checkedField = (field: Field, value: unknown) => {
  const [, type, check] = field
  if (type === "f64?" && value === null) return
  if (check !== undefined) {
    check(value)
    return
  }
  if (typeof type !== "string") {
    v.choice(value, type)
    return
  }
  switch (type) {
    case "u8":
      v.integer(value, 0, 255)
      break
    case "u32":
      v.u32(value)
      break
    case "f64":
    case "f64?":
      v.number(value)
      break
    case "bool":
      v.boolean(value)
      break
    case "step?":
      if (value !== null) v.step(value)
      break
    case "dots": {
      const dots = v.list(value)
      if (dots.length !== 4) malformed("Expected four voice dots")
      dots.forEach((dot) => v.integer(dot, 0, 255))
      break
    }
  }
}
const writeField = (writer: Writer, field: Field, value: unknown) => {
  checkedField(field, value)
  const type = field[1]
  if (typeof type !== "string") {
    writer.u8(type.indexOf(value as never))
    return
  }
  switch (type) {
    case "u8":
      writer.u8(value as number)
      break
    case "u32":
      writer.u32(value as number)
      break
    case "f64":
      writer.f64(value as number)
      break
    case "bool":
      writer.u8(value ? 1 : 0)
      break
    case "step?":
      writer.u8(value === null ? NULL_U8 : (value as number))
      break
    case "f64?":
      writer.u8(value === null ? 0 : 1)
      writer.f64(value === null ? 0 : (value as number))
      break
    case "dots":
      for (const dot of value as number[]) writer.u8(dot)
      break
  }
}
const readBool = (reader: Reader): boolean => {
  const value = reader.u8()
  if (value > 1) malformed("Invalid binary boolean")
  return value === 1
}
const readField = (
  reader: Reader,
  field: Field,
  materialize: boolean,
): unknown => {
  const type = field[1]
  let value: unknown
  if (typeof type !== "string") {
    value = type[reader.u8()]
    if (value === undefined) malformed("Unknown binary enum")
  } else
    switch (type) {
      case "u8":
        value = reader.u8()
        break
      case "u32":
        value = reader.u32()
        break
      case "f64":
        value = reader.f64()
        break
      case "bool":
        value = readBool(reader)
        break
      case "step?": {
        const n = reader.u8()
        value = n === NULL_U8 ? null : n
        break
      }
      case "f64?": {
        const present = readBool(reader)
        const number = reader.f64()
        if (!present && !Object.is(number, 0))
          malformed("Nonzero absent binary field")
        value = present ? number : null
        break
      }
      case "dots":
        reader.need(4)
        if (!materialize) {
          reader.raw(4)
          return undefined
        }
        value = [reader.u8(), reader.u8(), reader.u8(), reader.u8()]
    }
  checkedField(field, value)
  return value
}

const writeControls = (writer: Writer, fields: Record<string, unknown>) => {
  let present = 0
  let values = 0
  if (fields.actions !== undefined) {
    v.checkActions(fields.actions, true)
    const object = v.record(fields.actions)
    ACTION_KEYS.forEach((key, bit) => {
      if (object[key] !== undefined) {
        present |= 1 << bit
        if (object[key]) values |= 1 << bit
      }
    })
  }
  const flags =
    (fields.actions !== undefined ? 1 : 0) |
    (fields.selectedVoice !== undefined ? 2 : 0) |
    (fields.accentAmount !== undefined ? 4 : 0)
  writer.u8(flags)
  writer.u8(present)
  writer.u8(values)
  writer.u8(
    fields.selectedVoice === undefined ? 0 : v.voice(fields.selectedVoice),
  )
  writer.f64(
    fields.accentAmount === undefined ? 0 : v.finite(fields.accentAmount),
  )
}
const readControls = (reader: Reader, materialize: boolean) => {
  const flags = reader.u8(),
    present = reader.u8(),
    values = reader.u8(),
    voice = reader.u8(),
    accent = reader.f64()
  if (
    flags > 7 ||
    present > 15 ||
    (values & ~present) !== 0 ||
    (!(flags & 1) && present !== 0)
  )
    malformed("Invalid binary control mask")
  if (flags & 2) v.voice(voice)
  else if (voice !== 0) malformed("Nonzero absent voice")
  if (flags & 4) v.finite(accent)
  else if (!Object.is(accent, 0)) malformed("Nonzero absent accent")
  if (!materialize) return undefined
  const result: Record<string, unknown> = { kind: "controls" }
  if (flags & 1) {
    const object: Record<string, boolean> = {}
    ACTION_KEYS.forEach((key, bit) => {
      if (present & (1 << bit)) object[key] = Boolean(values & (1 << bit))
    })
    result.actions = object
  }
  if (flags & 2) result.selectedVoice = voice
  if (flags & 4) result.accentAmount = accent
  return result
}

export const writeRecord = (
  writer: Writer,
  record: WireRecord,
  group: number,
  budget: ValueBudget,
  receiver: BinaryReceiver,
): void => {
  const fields = v.record(record)
  const event =
    fields.kind === "event" ? v.record(fields.event).type : undefined
  const definition = writeDefinition(group, fields.kind, event)
  if (definition === undefined) malformed("Unknown or misplaced binary record")
  checkReceiver(definition, receiver)
  const begin = writer.offset
  writer.u16(definition.tag)
  writer.u16(0)
  writer.u32(0)
  if (definition.fields !== undefined) {
    const object = definition.event
      ? v.record(fields.event)
      : definition.nested
        ? v.record(fields[definition.nested])
        : fields
    for (const field of definition.fields)
      writeField(writer, field, object[field[0]])
  } else if (definition.cold) {
    const { kind: _kind, ...payload } = fields
    // Bound the entire structure before recursive schema checks.
    const start = writer.offset
    writeValue(writer, payload, budget)
    if (writer.offset === start) malformed("Empty cold binary record")
    v.checkCold(definition.kind, payload)
  } else
    switch (definition.kind) {
      case "controls":
        writeControls(writer, fields)
        break
      case "savedScalarPatch":
      case "scalarPatch": {
        if (definition.kind === "savedScalarPatch") v.checkSavedScalar(fields)
        else v.checkScalar(fields)
        writer.f64(fields.baseRevision as number)
        writer.u8(fields.voice === null ? NULL_U8 : (fields.voice as number))
        writer.u8(BINARY_SCALAR_FIELDS.indexOf(fields.field as never))
        writer.f64(fields.value as number)
        break
      }
      case "envelopePoints": {
        writer.f64(v.identity(fields.baseRevision))
        writer.u8(v.step(fields.step))
        writer.f64(v.integer(fields.envelopeId))
        const points = v.list(fields.points)
        budget.take(points.length)
        writer.u32(bounded(points.length, BINARY_LIMITS.items))
        let previous = -Infinity
        for (const point of points) {
          const own = v.record(point),
            time = v.pointTime(own.time)
          if (time < previous) malformed("Envelope points must remain ordered")
          previous = time
          writer.f64(time)
          writer.f64(v.midi(own.value))
        }
        break
      }
      case "collision": {
        const collision = v.record(fields.collision)
        writer.f64(v.finite(collision.note))
        writer.f64(v.finite(collision.start))
        writer.f64(v.finite(collision.end))
        const dots = v.list(collision.dots)
        budget.take(dots.length)
        writer.u32(bounded(dots.length, BINARY_LIMITS.items))
        for (const dot of dots) {
          const own = v.record(dot)
          writer.u8(v.voice(own.voice))
          writer.u32(v.u32(own.dot))
        }
        break
      }
      case "bytes": {
        if (!(fields.bytes instanceof Uint8Array))
          malformed("Expected binary bytes")
        writer.u32(fields.bytes.byteLength)
        writer.raw(fields.bytes)
        break
      }
      case "error": {
        const error = record as BinaryErrorRecord
        writer.u8(BINARY_ERRORS.indexOf(v.choice(error.code, BINARY_ERRORS)))
        writer.f64(error.record === null ? -1 : v.u32(error.record))
        if (typeof error.message !== "string")
          malformed("Expected binary error message")
        writeValue(writer, error.message, budget)
        break
      }
      default:
        malformed("Unknown binary record")
    }
  // Back-patch the u32 payload length at prefix offset 4; the 8-byte prefix
  // (u16 tag, u16 flags, u32 length) is not part of the length (recordSpan).
  writer.lengthAt(begin + 4, writer.offset - begin - 8)
  writer.align()
}

export const readRecord = (
  reader: Reader,
  tag: number,
  group: number,
  budget: ValueBudget,
  materialize: boolean,
): WireRecord | undefined => {
  const definition = recordDefinition(tag, group)
  let result: unknown
  if (definition.fields !== undefined) {
    const fields: Record<string, unknown> | undefined = materialize
      ? {}
      : undefined
    for (const field of definition.fields) {
      const value = readField(reader, field, materialize)
      if (fields) fields[field[0]] = value
    }
    if (fields)
      result = definition.event
        ? { kind: "event", event: { type: definition.event, ...fields } }
        : definition.nested
          ? { kind: definition.kind, [definition.nested]: fields }
          : { kind: definition.kind, ...fields }
  } else if (definition.cold) {
    const payload = v.record(readValue(reader, budget))
    if (Object.hasOwn(payload, "kind"))
      malformed("Unexpected cold record discriminator")
    v.checkCold(definition.kind, payload)
    if (materialize) result = { kind: definition.kind, ...payload }
  } else
    switch (definition.kind) {
      case "controls":
        result = readControls(reader, materialize)
        break
      case "savedScalarPatch":
      case "scalarPatch": {
        const baseRevision = reader.f64(),
          rawVoice = reader.u8(),
          field = BINARY_SCALAR_FIELDS[reader.u8()],
          value = reader.f64()
        const fields = {
          kind: definition.kind,
          baseRevision,
          voice: rawVoice === NULL_U8 ? null : rawVoice,
          field,
          value,
        }
        if (definition.kind === "savedScalarPatch") v.checkSavedScalar(fields)
        else v.checkScalar(fields)
        if (materialize) result = fields
        break
      }
      case "envelopePoints": {
        const baseRevision = v.identity(reader.f64()),
          step = v.step(reader.u8()),
          envelopeId = v.integer(reader.f64())
        const count = bounded(reader.u32(), BINARY_LIMITS.items)
        budget.take(count)
        reader.need(count * 16)
        const points: { time: number; value: number }[] | undefined =
          materialize ? [] : undefined
        let previous = -Infinity
        for (let i = 0; i < count; i++) {
          const time = v.pointTime(reader.f64()),
            value = v.midi(reader.f64())
          if (time < previous) malformed("Envelope points must remain ordered")
          previous = time
          points?.push({ time, value })
        }
        if (materialize)
          result = {
            kind: "envelopePoints",
            baseRevision,
            step,
            envelopeId,
            points,
          }
        break
      }
      case "collision": {
        const note = v.finite(reader.f64()),
          start = v.finite(reader.f64()),
          end = v.finite(reader.f64())
        const count = bounded(reader.u32(), BINARY_LIMITS.items)
        budget.take(count)
        reader.need(count * 5)
        const dots: { voice: number; dot: number }[] | undefined = materialize
          ? []
          : undefined
        for (let i = 0; i < count; i++) {
          const voice = v.voice(reader.u8()),
            dot = reader.u32()
          dots?.push({ voice, dot })
        }
        if (materialize)
          result = { kind: "collision", collision: { note, start, end, dots } }
        break
      }
      case "bytes": {
        const bytes = reader.raw(bounded(reader.u32(), BINARY_LIMITS.bytes))
        if (materialize) result = { kind: "bytes", bytes: bytes.slice() }
        break
      }
      case "error": {
        const code = BINARY_ERRORS[reader.u8()]
        if (code === undefined) malformed("Unknown binary error code")
        const index = reader.f64(),
          record = index === -1 ? null : v.u32(index)
        const message = readValue(reader, budget)
        if (typeof message !== "string")
          malformed("Expected binary error message")
        if (materialize) result = { kind: "error", code, record, message }
        break
      }
      default:
        malformed("Unknown binary record")
    }
  reader.end()
  return result as WireRecord | undefined
}
