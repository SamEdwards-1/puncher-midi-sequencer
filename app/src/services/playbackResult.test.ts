import {
  BINARY_LIMITS,
  type BinaryIdentity,
  createDefaultPatch,
  Engine,
  type EngineEvent,
  encodeBinaryMessage,
  inspectBinaryMessage,
} from "@midiseq/core"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { PlaybackBatch } from "./playbackProtocol"
import {
  createPlaybackResultState,
  decodePlaybackResult,
  decodePlaybackResultAsync,
  packPlaybackBatch,
  RawPlaybackResult,
} from "./playbackResult"

const nativeClone = structuredClone
const ownClone = (value: unknown, options?: StructuredSerializeOptions) => {
  const cloned = nativeClone(value, options)
  if (Object.prototype.toString.call(value) === "[object ArrayBuffer]") {
    const own = new ArrayBuffer((cloned as ArrayBuffer).byteLength)
    new Uint8Array(own).set(new Uint8Array(cloned as ArrayBuffer))
    return own
  }
  return cloned
}
beforeEach(() => vi.stubGlobal("structuredClone", ownClone))
afterEach(() => vi.unstubAllGlobals())
const required = <T>(value: T | null | undefined): T => {
  if (value == null) throw Error("Missing test result")
  return value
}
const id = (sequence = 1, run = 2): BinaryIdentity => ({
  sequence,
  run,
  revision: 3,
  engine: 0,
  job: null,
})
const status = { position: 0, isStarted: true, nextStepBeat: 0.5 }
const local = (value: unknown): unknown =>
  Array.isArray(value)
    ? Array.from(value, local)
    : value !== null && typeof value === "object"
      ? Object.fromEntries(
          Object.entries(value).map(([key, value]) => [key, local(value)]),
        )
      : value
// jsdom's structuredClone shim returns Node-realm objects; browser workers do not.
const snapshot = () =>
  local(
    new Engine(createDefaultPatch(), { seed: 17 }).snapshot(),
  ) as import("@midiseq/core").EngineSnapshot
const sample = (
  events: EngineEvent[] = [],
  from = snapshot(),
): PlaybackBatch => ({
  events,
  rounds: [{ beat: 0, step: 0, from }],
  done: false,
  beat: 0.25,
  toBeat: 0.5,
  ms: 2,
})
describe("transferable live playback results", () => {
  it("compresses dispersed continuation changes and rejects out-of-bounds changed-byte runs atomically", () => {
    const sender = createPlaybackResultState(),
      receiver = createPlaybackResultState(),
      first = sample(),
      second = sample()
    second.rounds[0].from.runtime.seqBeat = 1
    second.rounds[0].from.rng = 123
    second.rounds[0].from.selectedVoice = 3
    decodePlaybackResult(
      packPlaybackBatch(first, id(), sender, status),
      id(),
      receiver,
    )
    const buffer = packPlaybackBatch(second, id(2), sender, status),
      before = receiver.snapshot
    let runOffset = 0
    inspectBinaryMessage(buffer).forEachRecord((record) => {
      if (record.tag === 48) {
        expect(record.payload.getUint8(4 + 24 + 9)).toBe(2)
        runOffset = record.payload.byteOffset + 4 + 24 + 36 + 4
      }
    })
    const firstSize = new DataView(buffer).getUint32(runOffset + 4, true)
    for (const corrupt of [
      (view: DataView) => view.setUint32(runOffset, 0xffffffff, true),
      (view: DataView) => view.setUint32(runOffset + 4, 0, true),
      (view: DataView) => view.setUint32(runOffset - 4, 0, true),
      (view: DataView) => view.setUint32(runOffset - 4, 0xffffffff, true),
      (view: DataView) =>
        view.setUint32(
          runOffset + 8 + firstSize,
          view.getUint32(runOffset, true),
          true,
        ),
      (view: DataView) => view.setUint8(runOffset - 31, 3),
      (view: DataView) => view.setUint32(runOffset - 20, 1, true),
      (view: DataView) =>
        view.setUint32(
          runOffset - 8,
          view.getUint32(runOffset - 8, true) + 8,
          true,
        ),
    ]) {
      const broken = buffer.slice(0)
      corrupt(new DataView(broken))
      expect(() => decodePlaybackResult(broken, id(2), receiver)).toThrow(
        /run|bounds|metadata/i,
      )
      expect(receiver.snapshot).toBe(before)
    }
    const actual = decodePlaybackResult(buffer, id(2), receiver)
    expect(actual.batch).toEqual(second)
    expect(actual.stats.snapshotWireBytes).toBeLessThan(
      actual.stats.snapshotFullBytes / 2,
    )
  })

  it("bounds raw event accumulation before a nonfinite budget can retain an unbounded packet graph", () => {
    const events: import("@midiseq/core").BinaryResult[] = Array.from(
      { length: 8192 },
      (_, i) => ({
        kind: "event",
        event: { type: "dot", beat: i / 8192, voice: 0, dot: i },
      }),
    )
    const packet = encodeBinaryMessage({
        ...id(),
        kind: "results",
        records: [
          ...events,
          { kind: "status", ...status },
          {
            kind: "rendered",
            done: false,
            beat: 0,
            spent: 4096,
            toBeat: null,
            ms: null,
          },
        ],
      }),
      state = createPlaybackResultState(),
      builder = new RawPlaybackResult(id(), state)
    for (let i = 0; i < BINARY_LIMITS.records / 8192; i++)
      builder.append(packet)
    expect(() => builder.append(packet)).toThrow(/event limit/i)
    expect(state.snapshot).toBeNull()
  })

  it("preserves all event kinds, ordering, signed times, partial progress and portable numeric continuation", () => {
    const from = snapshot()
    from.actions.hold = true
    from.runtime.seqBeat = -0
    from.runtime.voices[0].nextBeat = Infinity
    from.runtime.envelope = {
      step: 0,
      startBeat: -0,
      lengthBeats: NaN,
      nextBeat: -Infinity,
      sent: { "-1e+100": NaN },
    }
    const events: EngineEvent[] = [
      { type: "program", beat: -0, voice: 0, channel: 1, program: 127 },
      {
        type: "cc",
        beat: 0,
        cc: 74,
        value: 64,
        channel: 1,
        output: "all",
        source: "step",
      },
      { type: "step", beat: 0, position: 0, step: 0, voiceDots: [0, 1, 2, 3] },
      { type: "dot", beat: 0, voice: 0, dot: 4294967295 },
      {
        type: "noteOn",
        beat: 0,
        voice: 0,
        note: 60.5,
        velocity: 64,
        channel: 1,
      },
      { type: "noteOff", beat: 0.25, voice: 0, note: 60.5, channel: 1 },
    ]
    const source = sample(events, from),
      buffer = packPlaybackBatch(
        source,
        id(),
        createPlaybackResultState(),
        status,
      )
    const result = decodePlaybackResult(
      buffer,
      id(),
      createPlaybackResultState(),
    )
    expect(result.batch).toEqual(source)
    expect(result.status).toEqual(status)
    expect(Object.is(required(result.batch).events[0].beat, -0)).toBe(true)
    expect(
      Number.isNaN(
        required(required(result.batch).rounds[0].from.runtime.envelope).sent[
          "-1e+100"
        ],
      ),
    ).toBe(true)
    const continued = new Engine(createDefaultPatch(), {
        from: required(result.batch).rounds[0].from,
      }),
      reference = new Engine(createDefaultPatch(), { from })
    expect(continued.snapshot()).toEqual(reference.snapshot())
  })
  it("delta-compresses repeated snapshots across acknowledged packets and resets the base on a new run", () => {
    const sender = createPlaybackResultState(),
      receiver = createPlaybackResultState(),
      batch = sample()
    const first = packPlaybackBatch(batch, id(), sender, status),
      one = decodePlaybackResult(first, id(), receiver)
    const second = packPlaybackBatch(batch, id(2), sender, status),
      two = decodePlaybackResult(second, id(2), receiver)
    expect(two.batch).toEqual(one.batch)
    expect(second.byteLength).toBeLessThan(first.byteLength)
    expect(two.stats.deltaSnapshots).toBe(1)
    const restarted = packPlaybackBatch(batch, id(3, 3), sender, status),
      fresh = decodePlaybackResult(
        restarted,
        id(3, 3),
        createPlaybackResultState(),
      )
    expect(fresh.stats.fullSnapshots).toBe(1)
    expect(fresh.batch).toEqual(batch)
  })
  it("rejects malformed snapshot metadata and unsupported live records without advancing cache or exposing events", () => {
    const sender = createPlaybackResultState(),
      receiver = createPlaybackResultState(),
      batch = sample([
        {
          type: "noteOn",
          beat: 0,
          voice: 0,
          note: 60,
          velocity: 64,
          channel: 1,
        },
      ])
    decodePlaybackResult(
      packPlaybackBatch(batch, id(), sender, status),
      id(),
      receiver,
    )
    const before = receiver.snapshot,
      buffer = packPlaybackBatch(batch, id(2), sender, status)
    inspectBinaryMessage(buffer).forEachRecord((record) => {
      if (record.tag === 48) record.payload.setUint16(8, 99, true)
    })
    expect(() => decodePlaybackResult(buffer, id(2), receiver)).toThrow(
      /version/i,
    )
    expect(receiver.snapshot).toBe(before)
    const wrong = encodeBinaryMessage({
      ...id(2),
      kind: "results",
      records: [{ kind: "previewDot", dot: { voice: 0, dot: 0, start: 0 } }],
    })
    expect(() => decodePlaybackResult(wrong, id(2), receiver)).toThrow(
      /live|playback/i,
    )
    expect(receiver.snapshot).toBe(before)
    expect(() =>
      decodePlaybackResult(
        packPlaybackBatch(null, id(3), sender),
        id(4),
        receiver,
      ),
    ).toThrow(/identity/i)
  })
  it("yields dense decode without publishing partial events or advancing a cancelled snapshot base", async () => {
    const events: EngineEvent[] = Array.from({ length: 1024 }, (_, i) => ({
        type: "dot",
        beat: i / 1024,
        voice: 0,
        dot: i,
      })),
      state = createPlaybackResultState()
    const buffer = packPlaybackBatch(
      sample(events),
      id(),
      createPlaybackResultState(),
      status,
    )
    let valid = true,
      yields = 0
    const cancelled = await decodePlaybackResultAsync(
      buffer,
      id(),
      state,
      () => valid,
      async () => {
        yields++
        valid = false
      },
    )
    expect(yields).toBe(1)
    expect(cancelled).toBeNull()
    expect(state.snapshot).toBeNull()
    yields = 0
    expect(buffer.byteLength).toBe(0)
    const retry = packPlaybackBatch(
      sample(events),
      id(),
      createPlaybackResultState(),
      status,
    )
    const complete = await decodePlaybackResultAsync(
      retry,
      id(),
      state,
      () => true,
      async () => {
        yields++
      },
    )
    expect(yields).toBe(3)
    expect(required(required(complete).batch).events).toEqual(events)
    expect(state.snapshot).not.toBeNull()
  })
  it("transfers dense ordered events without retaining or recycling the received wire buffer", () => {
    const events: EngineEvent[] = Array.from({ length: 6144 }, (_, i) => ({
      type: "cc",
      beat: i / 1024,
      cc: i % 128,
      value: i % 128,
      channel: 1,
      output: "all",
      source: "step",
    }))
    const source = sample(events),
      buffer = packPlaybackBatch(
        source,
        id(),
        createPlaybackResultState(),
        status,
      )
    const moved = structuredClone(buffer, { transfer: [buffer] }),
      owned = new ArrayBuffer(moved.byteLength)
    new Uint8Array(owned).set(new Uint8Array(moved))
    expect(buffer.byteLength).toBe(0)
    const decoded = decodePlaybackResult(
      owned,
      id(),
      createPlaybackResultState(),
    )
    expect(required(decoded.batch).events).toEqual(events)
    expect(decoded.stats.events).toBe(6144)
    new Uint8Array(owned).fill(0)
    expect(required(decoded.batch).events[6143]).toEqual(events[6143])
    expect(required(decoded.batch).rounds[0].from).toEqual(
      source.rounds[0].from,
    )
  })
})
