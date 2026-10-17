import {
  BINARY_HEADER_BYTES,
  BINARY_LIMITS,
  type BinaryIdentity,
  BinaryProtocolError,
  type BinaryRecordView,
  type BinaryResult,
  decodeBinaryMessage,
  decodeBinaryRecord,
  type EngineEvent,
  type EngineSnapshot,
  encodeBinaryMessage,
  HEADER_OFFSET,
  inspectBinaryMessage,
  peekBinaryHeader,
  recordSpan,
  type StepIndex,
  type VoiceIndex,
} from "@midiseq/core"
import type { PlaybackBatch } from "./playbackProtocol"

// The playback result wire, worker side and page side: packs a batch's
// events, snapshots and rounds into one MSQB result packet and decodes it
// back into a PlaybackBatch under cumulative byte limits.
//
// Section map:
//   === Limits and snapshot records ===
//   === MSQR snapshot frame ===   live-only framing inside a bytes(48) record
//   === Packing ===               RawPlaybackResult (native), packPlaybackBatch (TS)
//   === Decoding ===              events, frames, continuation checks
//   === Drivers ===               sync and async adapters
// === Limits and snapshot records ===
/** The byte encoding a null step, as core's records.ts `NULL_U8`. */
const NULL_U8 = 255
export type PlaybackStatus = Omit<
  Extract<BinaryResult, { kind: "status" }>,
  "kind"
>
interface SnapshotBase {
  run: number
  id: number
  record: Uint8Array
}
/** The byte budget every cumulative snapshot bound below is held to. */
export interface PlaybackResultLimits {
  bytes: number
}
export interface PlaybackResultState {
  snapshot: SnapshotBase | null
  limits: PlaybackResultLimits
}
// The budget lives on the state rather than being read from BINARY_LIMITS at
// each check so a test can shrink it without mocking "@midiseq/core": vitest's
// warm vmThreads workers hand a sibling file's cached real module to this one,
// which made such a mock apply only sometimes (playbackResultBounds.test.ts).
export const createPlaybackResultState = (
  limits: PlaybackResultLimits = BINARY_LIMITS,
): PlaybackResultState => ({
  snapshot: null,
  limits: { bytes: limits.bytes },
})
export interface PlaybackResultStats {
  events: number
  rounds: number
  fullSnapshots: number
  deltaSnapshots: number
  snapshotFullBytes: number
  snapshotWireBytes: number
  bytes: number
  decodeActiveMs: number
  decodeWaitMs: number
  maxChunkMs: number
  yields: number
}
function fail(message: string): never {
  throw new BinaryProtocolError("malformed", message)
}
const checkedLength = (n: number, maximum: number) => {
  if (!Number.isSafeInteger(n) || n < 0 || n > maximum)
    fail("Playback result limit")
  return n
}
const recordBytes = (record: BinaryRecordView) => {
  const offset = record.payload.byteOffset - 8,
    end = record.payload.byteOffset + record.payload.byteLength
  return new Uint8Array(
    record.payload.buffer,
    offset,
    end + ((8 - (end % 8)) % 8) - offset,
  )
}
export const encodePlaybackSnapshotRecord = (
  snapshot: EngineSnapshot,
  identity: BinaryIdentity,
): Uint8Array =>
  new Uint8Array(
    encodeBinaryMessage({
      ...identity,
      kind: "results",
      records: [{ kind: "snapshot", snapshot }],
    }),
    BINARY_HEADER_BYTES,
  )

// === MSQR snapshot frame ===
interface RoundBytes {
  beat: number
  step: StepIndex | null
  record: Uint8Array
}
const FRAME_MAGIC = 0x5251534d // MSQR; private live framing inside shared bytes48.
export const MAX_PLAYBACK_ROUNDS = 128
const FRAME_HEADER = 24,
  ROUND_HEADER = 36
// Equal-length snapshots often change fields at both ends (RNG/voice state).
// Retain only changed byte runs, merging gaps <=8 bytes to amortize run headers.
const changedRuns = (
  old: Uint8Array,
  next: Uint8Array,
  maximum: number,
): Uint8Array | null => {
  if (old.length !== next.length || maximum <= 4) return null
  const runs: { start: number; end: number }[] = []
  let start = -1,
    end = 0,
    size = 4
  const finish = () => {
    runs.push({ start, end })
    size += 8 + end - start
    start = -1
    return size < maximum
  }
  for (let i = 0; i < next.length; i++) {
    if (old[i] !== next[i]) {
      if (start < 0) start = i
      end = i + 1
    } else if (start >= 0 && i - end >= 8 && !finish()) return null
  }
  if (start >= 0 && !finish()) return null
  if (!runs.length) return null
  const bytes = new Uint8Array(size),
    view = new DataView(bytes.buffer)
  view.setUint32(0, runs.length, true)
  let offset = 4
  for (const run of runs) {
    view.setUint32(offset, run.start, true)
    view.setUint32(offset + 4, run.end - run.start, true)
    offset += 8
    bytes.set(next.subarray(run.start, run.end), offset)
    offset += run.end - run.start
  }
  return bytes
}
const frameRounds = (
  rounds: RoundBytes[],
  identity: BinaryIdentity,
  state: PlaybackResultState,
) => {
  let base = state.snapshot?.run === identity.run ? state.snapshot : null
  const original = base,
    plans: {
      round: RoundBytes
      id: number
      prefix: number
      suffix: number
      middle: Uint8Array
      delta: number
    }[] = []
  checkedLength(rounds.length, MAX_PLAYBACK_ROUNDS)
  let length = FRAME_HEADER,
    snapshotBytes = 0
  for (const round of rounds) {
    if (
      !Number.isFinite(round.beat) ||
      (round.step !== null &&
        (!Number.isInteger(round.step) || round.step < 0 || round.step > 63))
    )
      fail("Playback round metadata")
    const bytes = round.record,
      id = (base?.id ?? 0) + 1
    checkedLength(id, Number.MAX_SAFE_INTEGER)
    snapshotBytes = checkedLength(
      snapshotBytes + bytes.byteLength,
      state.limits.bytes,
    )
    let prefix = 0,
      suffix = 0
    if (base) {
      const old = base.record,
        shared = Math.min(old.length, bytes.length)
      while (prefix < shared && old[prefix] === bytes[prefix]) prefix++
      while (
        suffix < shared - prefix &&
        old[old.length - 1 - suffix] === bytes[bytes.length - 1 - suffix]
      )
        suffix++
    }
    let delta = base !== null && prefix + suffix > 0 ? 1 : 0
    if (!delta) {
      prefix = 0
      suffix = 0
    }
    let middle = bytes.subarray(prefix, bytes.length - suffix)
    const sparse = base ? changedRuns(base.record, bytes, middle.length) : null
    if (sparse) {
      delta = 2
      prefix = 0
      suffix = 0
      middle = sparse
    }
    plans.push({ round, id, prefix, suffix, middle, delta })
    length = checkedLength(
      length + ROUND_HEADER + middle.length,
      state.limits.bytes,
    )
    base = { run: identity.run, id, record: bytes }
  }
  const frame = new Uint8Array(length),
    view = new DataView(frame.buffer)
  view.setUint32(0, FRAME_MAGIC, true)
  view.setUint16(4, 1, true)
  view.setUint32(8, checkedLength(rounds.length, MAX_PLAYBACK_ROUNDS), true)
  view.setFloat64(16, original?.id ?? 0, true)
  let offset = FRAME_HEADER
  for (const p of plans) {
    view.setFloat64(offset, p.round.beat, true)
    view.setUint8(offset + 8, p.round.step ?? NULL_U8)
    view.setUint8(offset + 9, Number(p.delta))
    view.setFloat64(offset + 12, p.id, true)
    view.setUint32(offset + 20, p.prefix, true)
    view.setUint32(offset + 24, p.suffix, true)
    view.setUint32(offset + 28, p.middle.length, true)
    view.setUint32(offset + 32, p.round.record.length, true)
    offset += ROUND_HEADER
    frame.set(p.middle, offset)
    offset += p.middle.length
  }
  return { frame, base }
}

// === Packing ===
/** Collect native fixed event records as borrowed slices of OWNED runtime output.
 * They remain local until finish copies them into one independently owned packet. */
export class RawPlaybackResult {
  private readonly events: Uint8Array[] = []
  private readonly rounds: RoundBytes[] = []
  private eventCount = 0
  private snapshotBytes = 0
  constructor(
    private readonly identity: BinaryIdentity,
    private readonly state: PlaybackResultState,
  ) {}
  append(
    buffer: ArrayBuffer,
    retain = true,
  ): { done: boolean; beat: number; spent: number; step: StepIndex | null } {
    const packet = inspectBinaryMessage(buffer, { receiver: "wasm" })
    let result: Extract<BinaryResult, { kind: "rendered" }> | undefined,
      step: StepIndex | null = null
    packet.forEachRecord((record) => {
      if (record.tag >= 32 && record.tag <= 37) {
        if (retain) {
          if (this.eventCount >= BINARY_LIMITS.records)
            throw new BinaryProtocolError(
              "limit",
              "Live playback event limit; consume bounded windows",
            )
          this.events.push(recordBytes(record))
          this.eventCount++
        }
        if (record.tag === 36 && step === null)
          step = record.payload.getUint8(9)
      } else if (record.tag === 41) {
        const decoded = decodeBinaryRecord(record)
        if (decoded?.kind !== "rendered" || result)
          fail("Native render progress")
        result = decoded
      } else if (record.tag !== 40) fail("Unexpected native playback record")
    })
    if (!result) fail("Native render progress missing")
    const progress = result as Extract<BinaryResult, { kind: "rendered" }>
    return {
      done: progress.done,
      beat: progress.beat,
      spent: progress.spent,
      step,
    }
  }
  round(beat: number, step: StepIndex | null, record: Uint8Array) {
    checkedLength(this.rounds.length + 1, MAX_PLAYBACK_ROUNDS)
    this.snapshotBytes = checkedLength(
      this.snapshotBytes + record.byteLength,
      this.state.limits.bytes,
    )
    this.rounds.push({ beat, step, record })
  }
  finish(
    progress: Omit<PlaybackBatch, "events" | "rounds">,
    status: PlaybackStatus,
    spent = 0,
  ): ArrayBuffer {
    const packed = frameRounds(this.rounds, this.identity, this.state)
    const meta: BinaryResult[] = [
      { kind: "status", ...status },
      { kind: "rendered", ...progress, spent },
    ]
    if (this.rounds.length) meta.push({ kind: "bytes", bytes: packed.frame })
    const suffix = encodeBinaryMessage({
      ...this.identity,
      kind: "results",
      records: meta,
    })
    const size = checkedLength(
        suffix.byteLength +
          this.events.reduce((n, bytes) => n + bytes.length, 0),
        this.state.limits.bytes,
      ),
      count = checkedLength(
        this.eventCount + meta.length,
        BINARY_LIMITS.records,
      )
    const output = new ArrayBuffer(size),
      bytes = new Uint8Array(output),
      view = new DataView(output)
    // Reuse the encoder's header, with the length and count of the spliced
    // packet (layout: encodeBinaryMessage in @midiseq/core).
    bytes.set(new Uint8Array(suffix, 0, BINARY_HEADER_BYTES))
    view.setUint32(HEADER_OFFSET.byteLength, size, true)
    view.setUint32(HEADER_OFFSET.count, count, true)
    let offset = BINARY_HEADER_BYTES
    for (const event of this.events) {
      bytes.set(event, offset)
      offset += event.length
    }
    bytes.set(new Uint8Array(suffix, BINARY_HEADER_BYTES), offset)
    this.state.snapshot = packed.base
    return output
  }
}
/** Only snapshot + terminal status are permitted by this sole-command native
 * call. Runtime/bridge already validated the complete packet; avoid decoding its
 * cold snapshot a second time merely to copy the record's bytes. */
export const nativeSnapshotRecord = (buffer: ArrayBuffer): Uint8Array => {
  const view = new DataView(buffer),
    offset = BINARY_HEADER_BYTES
  if (
    view.byteLength < offset + 8 ||
    peekBinaryHeader(view).count !== 2 ||
    view.getUint16(offset, true) !== 42
  )
    fail("Native playback snapshot missing")
  let aligned: number
  try {
    aligned = recordSpan(view, offset).next
  } catch {
    return fail("Native playback snapshot bounds")
  }
  if (aligned > view.byteLength - 8 || view.getUint16(aligned, true) !== 40)
    fail("Native playback snapshot bounds")
  return new Uint8Array(buffer, offset, aligned - offset)
}

/** TS events already exist: encode their fixed records once, not through JSON. */
export const packPlaybackBatch = (
  batch: PlaybackBatch | null,
  identity: BinaryIdentity,
  state: PlaybackResultState,
  status?: PlaybackStatus,
  spent = 0,
  preparedSnapshots?: readonly Uint8Array[],
): ArrayBuffer => {
  if (batch === null) {
    const buffer = encodeBinaryMessage({
      ...identity,
      kind: "results",
      records: [],
    })
    if (state.snapshot?.run !== identity.run) state.snapshot = null
    return buffer
  }
  if (!status) fail("Playback status missing")
  checkedLength(batch.rounds.length, MAX_PLAYBACK_ROUNDS)
  if (preparedSnapshots && preparedSnapshots.length !== batch.rounds.length)
    fail("Playback prepared snapshot count")
  let snapshotBytes = 0
  const rounds = batch.rounds.map((round, index) => {
      const record =
        preparedSnapshots?.[index] ??
        encodePlaybackSnapshotRecord(round.from, identity)
      snapshotBytes = checkedLength(
        snapshotBytes + record.byteLength,
        state.limits.bytes,
      )
      return { ...round, record }
    }),
    packed = frameRounds(rounds, identity, state)
  const records: BinaryResult[] = [
    ...batch.events.map((event): BinaryResult => ({ kind: "event", event })),
    { kind: "status", ...status },
    {
      kind: "rendered",
      done: batch.done,
      beat: batch.beat,
      spent,
      toBeat: batch.toBeat,
      ms: batch.ms,
    },
  ]
  if (rounds.length) records.push({ kind: "bytes", bytes: packed.frame })
  const buffer = encodeBinaryMessage({ ...identity, kind: "results", records })
  state.snapshot = packed.base
  return buffer
}
// === Decoding ===
const eventFromBytes = (
  tag: number,
  p: DataView,
  offset: number,
): EngineEvent => {
  const beat = p.getFloat64(offset, true)
  switch (tag) {
    case 32:
      return {
        type: "noteOn",
        beat,
        voice: p.getUint8(offset + 8) as VoiceIndex,
        note: p.getFloat64(offset + 9, true),
        velocity: p.getFloat64(offset + 17, true),
        channel: p.getUint8(offset + 25),
      }
    case 33:
      return {
        type: "noteOff",
        beat,
        voice: p.getUint8(offset + 8) as VoiceIndex,
        note: p.getFloat64(offset + 9, true),
        channel: p.getUint8(offset + 17),
      }
    case 34:
      return {
        type: "program",
        beat,
        voice: p.getUint8(offset + 8) as VoiceIndex,
        channel: p.getUint8(offset + 9),
        program: p.getUint8(offset + 10),
      }
    case 35:
      return {
        type: "cc",
        beat,
        cc: p.getUint8(offset + 8),
        value: p.getFloat64(offset + 9, true),
        channel: p.getUint8(offset + 17),
        output:
          p.getUint8(offset + 18) === 0
            ? "all"
            : ((p.getUint8(offset + 18) - 1) as VoiceIndex),
        source: (["step", "modulation", "mod"] as const)[
          p.getUint8(offset + 19)
        ],
      }
    case 36:
      return {
        type: "step",
        beat,
        position: p.getUint8(offset + 8),
        step: p.getUint8(offset + 9),
        voiceDots: [
          p.getUint8(offset + 10),
          p.getUint8(offset + 11),
          p.getUint8(offset + 12),
          p.getUint8(offset + 13),
        ],
      }
    case 37:
      return {
        type: "dot",
        beat,
        voice: p.getUint8(offset + 8) as VoiceIndex,
        dot: p.getUint32(offset + 9, true),
      }
    default:
      return fail("Unsupported live event")
  }
}
function* decodeRounds(
  frame: Uint8Array,
  header: Uint8Array,
  identity: BinaryIdentity,
  state: PlaybackResultState,
  stats: PlaybackResultStats,
) {
  const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength)
  if (view.byteLength < FRAME_HEADER || view.getUint32(0, true) !== FRAME_MAGIC)
    fail("Playback snapshot frame")
  if (view.getUint16(4, true) !== 1)
    fail("Unsupported playback snapshot version")
  if (view.getUint16(6, true) || view.getUint32(12, true))
    fail("Playback snapshot reserved fields")
  const count = checkedLength(view.getUint32(8, true), MAX_PLAYBACK_ROUNDS)
  if (count === 0) fail("Empty playback snapshot frame")
  let base = state.snapshot?.run === identity.run ? state.snapshot : null,
    offset = FRAME_HEADER
  if (view.getFloat64(16, true) !== (base?.id ?? 0))
    fail("Playback snapshot base mismatch")
  const rounds: PlaybackBatch["rounds"] = []
  for (let i = 0; i < count; i++) {
    if (offset > view.byteLength - ROUND_HEADER) fail("Playback round prefix")
    const beat = view.getFloat64(offset, true),
      step = view.getUint8(offset + 8),
      delta = view.getUint8(offset + 9),
      id = view.getFloat64(offset + 12, true),
      prefix = view.getUint32(offset + 20, true),
      suffix = view.getUint32(offset + 24, true),
      middle = view.getUint32(offset + 28, true),
      length = checkedLength(
        view.getUint32(offset + 32, true),
        state.limits.bytes - BINARY_HEADER_BYTES,
      )
    if (
      !Number.isFinite(beat) ||
      (step !== NULL_U8 && step > 63) ||
      delta > 2 ||
      view.getUint16(offset + 10, true) ||
      !Number.isSafeInteger(id) ||
      id !== (base?.id ?? 0) + 1 ||
      length < 8 ||
      length % 8
    )
      fail("Playback round metadata")
    offset += ROUND_HEADER
    if (middle > view.byteLength - offset)
      fail("Playback snapshot delta bounds")
    const snapshotBytes = checkedLength(
      stats.snapshotFullBytes + length,
      state.limits.bytes,
    )
    const record = new Uint8Array(length)
    if (delta === 2) {
      if (
        !base ||
        base.record.length !== length ||
        prefix ||
        suffix ||
        middle < 4
      )
        fail("Playback snapshot run bounds")
      record.set(base.record)
      const count = view.getUint32(offset, true),
        limit = offset + middle
      if (count === 0 || count > length) fail("Playback snapshot run count")
      let cursor = offset + 4,
        lastEnd = 0
      for (let run = 0; run < count; run++) {
        if (cursor > limit - 8) fail("Playback snapshot run prefix")
        const start = view.getUint32(cursor, true),
          size = view.getUint32(cursor + 4, true)
        cursor += 8
        if (
          size === 0 ||
          start < lastEnd ||
          start > length - size ||
          size > limit - cursor
        )
          fail("Playback snapshot run bounds")
        record.set(frame.subarray(cursor, cursor + size), start)
        cursor += size
        lastEnd = start + size
      }
      if (cursor !== limit) fail("Playback snapshot run trailing bytes")
    } else {
      if (
        prefix + suffix + middle !== length ||
        (!delta && (prefix !== 0 || suffix !== 0)) ||
        (delta && (!base || prefix + suffix > base.record.length))
      )
        fail("Playback snapshot delta bounds")
      if (delta && base) {
        record.set(base.record.subarray(0, prefix))
        record.set(
          base.record.subarray(base.record.length - suffix),
          length - suffix,
        )
      }
      record.set(frame.subarray(offset, offset + middle), prefix)
    }
    if (delta) stats.deltaSnapshots++
    else stats.fullSnapshots++
    offset += middle
    const snapshotPacket = new ArrayBuffer(BINARY_HEADER_BYTES + length),
      bytes = new Uint8Array(snapshotPacket),
      packetView = new DataView(snapshotPacket)
    bytes.set(header)
    packetView.setUint32(
      HEADER_OFFSET.byteLength,
      snapshotPacket.byteLength,
      true,
    )
    packetView.setUint32(HEADER_OFFSET.count, 1, true)
    bytes.set(record, BINARY_HEADER_BYTES)
    const decoded = decodeBinaryMessage(snapshotPacket)
    if (
      decoded.kind !== "results" ||
      decoded.records.length !== 1 ||
      decoded.records[0].kind !== "snapshot"
    )
      fail("Playback continuation snapshot")
    rounds.push({
      beat,
      step: step === NULL_U8 ? null : step,
      from: (decoded.records[0] as Extract<BinaryResult, { kind: "snapshot" }>)
        .snapshot,
    })
    base = { run: identity.run, id, record }
    stats.snapshotFullBytes = snapshotBytes
    if ((i + 1) % 4 === 0 && i + 1 < count) yield
  }
  if (offset !== view.byteLength) fail("Playback snapshot trailing bytes")
  stats.rounds = count
  stats.snapshotWireBytes = frame.byteLength
  return { rounds, base }
}

/** Validate all layout/identity/continuation BEFORE publishing any event or cache
 * state. Event objects are created once for device routing and pause retention. */
function* playbackSteps(
  buffer: ArrayBuffer,
  expected: BinaryIdentity,
  state: PlaybackResultState,
) {
  const packet = inspectBinaryMessage(buffer),
    identity = packet.header
  if (
    expected.engine !== 0 ||
    expected.job !== null ||
    identity.kind !== "results" ||
    identity.sequence !== expected.sequence ||
    identity.revision !== expected.revision ||
    identity.run !== expected.run ||
    identity.job !== null ||
    identity.engine !== 0
  )
    fail("Playback result identity mismatch")
  const stats: PlaybackResultStats = {
    events: 0,
    rounds: 0,
    fullSnapshots: 0,
    deltaSnapshots: 0,
    snapshotFullBytes: 0,
    snapshotWireBytes: 0,
    bytes: buffer.byteLength,
    decodeActiveMs: 0,
    decodeWaitMs: 0,
    maxChunkMs: 0,
    yields: 0,
  }
  if (identity.count === 0) {
    if (state.snapshot?.run !== identity.run) state.snapshot = null
    return { identity, batch: null, status: null, spent: 0, stats }
  }
  const events: EngineEvent[] = [],
    view = new DataView(buffer)
  let eventEnd = BINARY_HEADER_BYTES,
    offset = BINARY_HEADER_BYTES
  let status: PlaybackStatus | null = null,
    progress: Extract<BinaryResult, { kind: "rendered" }> | null = null,
    frame: Uint8Array | null = null,
    phase = 0
  // Core inspected every field first. This shallow prefix walk collects only
  // three metadata views; it avoids allocating an event view/object graph before
  // cooperative decoding begins. Claimed async input has exclusive ownership.
  for (let i = 0; i < identity.count; i++) {
    const { tag, length, payload, next } = recordSpan(view, offset)
    offset = next
    if (tag >= 32 && tag <= 37) {
      if (phase !== 0) fail("Playback event after terminal metadata")
      eventEnd = offset
      stats.events++
      continue
    }
    const record: BinaryRecordView = {
      tag,
      group: 2,
      payload: new DataView(buffer, payload, length),
    }
    if (tag === 40) {
      if (phase !== 0 || status) fail("Playback status order")
      const value = decodeBinaryRecord(record)
      if (value?.kind !== "status") fail("Playback status")
      const { kind: _, ...fields } = value as Extract<
        BinaryResult,
        { kind: "status" }
      >
      status = fields
      phase = 1
      continue
    }
    if (tag === 41) {
      if (phase !== 1 || progress) fail("Playback progress order")
      const value = decodeBinaryRecord(record)
      if (
        value?.kind !== "rendered" ||
        value.toBeat === null ||
        value.ms === null ||
        !Number.isFinite(value.beat) ||
        !Number.isFinite(value.toBeat)
      )
        fail("Playback progress")
      progress = value as Extract<BinaryResult, { kind: "rendered" }>
      phase = 2
      continue
    }
    if (tag === 48) {
      if (phase !== 2 || frame) fail("Playback snapshot order")
      frame = new Uint8Array(buffer, payload + 4, view.getUint32(payload, true))
      phase = 3
      continue
    }
    fail("Unsupported live playback result")
  }
  if (!status || !progress) fail("Playback terminal progress missing")
  offset = BINARY_HEADER_BYTES
  for (let i = 0; i < stats.events; i++) {
    const { tag, payload, next } = recordSpan(view, offset)
    events.push(eventFromBytes(tag, view, payload))
    offset = next
    if ((i + 1) % 256 === 0 && offset < eventEnd) yield
  }
  const decoded = frame
    ? yield* decodeRounds(
        frame,
        new Uint8Array(buffer, 0, BINARY_HEADER_BYTES),
        identity,
        state,
        stats,
      )
    : {
        rounds: [],
        base: state.snapshot?.run === identity.run ? state.snapshot : null,
      }
  const result = progress as Extract<BinaryResult, { kind: "rendered" }>
  const batch: PlaybackBatch = {
    events,
    rounds: decoded.rounds,
    done: result.done,
    beat: result.beat,
    toBeat: result.toBeat ?? fail("Playback horizon missing"),
    ms: result.ms ?? fail("Playback worker timing missing"),
  }
  state.snapshot = decoded.base
  return {
    identity,
    batch,
    status: status as PlaybackStatus,
    spent: result.spent,
    stats,
  }
}

// === Drivers ===
/** Synchronous adapter for focused tests and small non-UI consumers. */
export const decodePlaybackResult = (
  buffer: ArrayBuffer,
  expected: BinaryIdentity,
  state: PlaybackResultState,
) => {
  const steps = playbackSteps(buffer, expected, state),
    start = performance.now()
  for (;;) {
    const next = steps.next()
    if (next.done) {
      next.value.stats.decodeActiveMs = performance.now() - start
      next.value.stats.maxChunkMs = next.value.stats.decodeActiveMs
      return next.value
    }
  }
}
/** Credit stays held while large replies yield between256 events/four snapshots.
 * Cancellation never publishes partial output or commits a snapshot base. */
export const decodePlaybackResultAsync = async (
  buffer: ArrayBuffer,
  expected: BinaryIdentity,
  state: PlaybackResultState,
  stillValid: () => boolean = () => true,
  schedule: () => Promise<void> = () =>
    new Promise((resolve) => setTimeout(resolve, 0)),
) => {
  // Move backing-store ownership before the first yield. Other message listeners
  // or stale holders see a detached buffer; no byte copy/recycling is requested.
  const owned = structuredClone(buffer, { transfer: [buffer] })
  const steps = playbackSteps(owned, expected, state)
  let active = 0,
    wait = 0,
    maximum = 0,
    yields = 0
  for (;;) {
    if (!stillValid()) return null
    const start = performance.now(),
      next = steps.next(),
      elapsed = performance.now() - start
    active += elapsed
    maximum = Math.max(maximum, elapsed)
    if (next.done) {
      Object.assign(next.value.stats, {
        decodeActiveMs: active,
        decodeWaitMs: wait,
        maxChunkMs: maximum,
        yields,
      })
      return next.value
    }
    const paused = performance.now()
    await schedule()
    wait += performance.now() - paused
    yields++
  }
}
