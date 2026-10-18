import {
  BINARY_LIMITS,
  type BinaryIdentity,
  createDefaultPatch,
  Engine,
  encodeBinaryMessage,
} from "@midiseq/core"
import { expect, it } from "vitest"
import {
  createPlaybackResultState,
  decodePlaybackResult,
  packPlaybackBatch,
} from "./playbackResult"
import { PlaybackRunner } from "./playbackRunner"

// Exercise exactly the production cumulative-bound logic with a small budget,
// avoiding a >32MiB decompression fixture in every focused CI run. The budget
// is injected, not mocked onto "@midiseq/core": with vitest's warm vmThreads
// workers a vi.mock of that module applied only when this file happened to run
// first, so the three bounds below passed or failed by file order.
const limits = { ...BINARY_LIMITS, bytes: 65536 }
const identity: BinaryIdentity = {
  sequence: 1,
  revision: 1,
  run: 1,
  job: null,
  engine: 0,
}
const local = (value: unknown): unknown =>
  Array.isArray(value)
    ? Array.from(value, local)
    : value !== null && typeof value === "object"
      ? Object.fromEntries(
          Object.entries(value).map(([key, each]) => [key, local(each)]),
        )
      : value
const fixture = () => {
  const from = local(
    new Engine(createDefaultPatch()).snapshot(),
  ) as import("@midiseq/core").EngineSnapshot
  Object.assign(from, { opaque: "x".repeat(4096) })
  const record = new Uint8Array(
    encodeBinaryMessage({
      ...identity,
      kind: "results",
      records: [{ kind: "snapshot", snapshot: from }],
    }),
    64,
  )
  const count = Math.ceil(limits.bytes / record.length) + 1
  return { from, record, count }
}
const status = { position: 0, isStarted: true, nextStepBeat: 1 }

it("rejects cumulative snapshot expansion even when every compressed delta and reconstructed record fits the wire budget", () => {
  const { record, count } = fixture()
  const frame = new Uint8Array(24 + count * 36 + record.length),
    view = new DataView(frame.buffer)
  view.setUint32(0, 0x5251534d, true)
  view.setUint16(4, 1, true)
  view.setUint32(8, count, true)
  let offset = 24
  for (let i = 0; i < count; i++) {
    view.setFloat64(offset, i / 4, true)
    view.setUint8(offset + 8, i % 64)
    view.setUint8(offset + 9, i ? 1 : 0)
    view.setFloat64(offset + 12, i + 1, true)
    view.setUint32(offset + 20, i ? record.length : 0, true)
    view.setUint32(offset + 28, i ? 0 : record.length, true)
    view.setUint32(offset + 32, record.length, true)
    offset += 36
    if (!i) {
      frame.set(record, offset)
      offset += record.length
    }
  }
  const buffer = encodeBinaryMessage({
    ...identity,
    kind: "results",
    records: [
      { kind: "status", ...status },
      { kind: "rendered", done: true, beat: 1, toBeat: 1, spent: 1, ms: 0 },
      { kind: "bytes", bytes: frame },
    ],
  })
  expect(buffer.byteLength).toBeLessThan(limits.bytes)
  const state = createPlaybackResultState(limits)
  expect(() => decodePlaybackResult(buffer, identity, state)).toThrow(
    /limit|budget/i,
  )
  expect(state.snapshot).toBeNull()
})

it("rejects oversized cumulative sender snapshots before committing a compressed continuation base", () => {
  const { from, count } = fixture(),
    state = createPlaybackResultState(limits)
  expect(() =>
    packPlaybackBatch(
      {
        events: [],
        rounds: Array.from({ length: count }, (_, i) => ({
          beat: i / 4,
          step: 0,
          from,
        })),
        done: true,
        beat: 1,
        toBeat: 1,
        ms: 0,
      },
      identity,
      state,
      status,
    ),
  ).toThrow(/limit|budget/i)
  expect(state.snapshot).toBeNull()
})

it("stops TypeScript snapshot production at the expanded budget instead of retaining all rounds before packing", () => {
  const patch = createDefaultPatch(),
    { from, count } = fixture()
  patch.size = 64
  patch.pace = "32ndT"
  patch.loop = { mode: "all", end: 63 }
  let snapshots = 0
  const runner = new PlaybackRunner((saved) => {
    const engine = new Engine(saved)
    engine.snapshot = () => {
      snapshots++
      return local(from) as typeof from
    }
    return engine
  }, limits)
  try {
    expect(() =>
      runner.batchBuffer(
        [
          { kind: "create", patch, options: { seed: 1 } },
          { kind: "start", beat: 0, from: null },
          {
            kind: "window",
            now: 0,
            anchorTime: 0,
            anchorBeat: 16,
            tempo: 120,
            lookaheadMs: 0,
            budget: 4096,
          },
        ],
        identity,
      ),
    ).toThrow(/limit|budget/i)
    expect(snapshots).toBeLessThanOrEqual(count)
  } finally {
    runner.dispose()
  }
})
