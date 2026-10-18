import {
  type BinaryIdentity,
  createDefaultPatch,
  decodeBinaryMessage,
} from "@midiseq/core"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { PlaybackWorkerMetrics } from "./PlaybackWorker"
import { createPlaybackWorkerClient as createPlaybackWorker } from "./PlaybackWorkerClient"
import type { PlaybackBatch, PlaybackReply } from "./playbackProtocol"
import { createPlaybackResultState, packPlaybackBatch } from "./playbackResult"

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

class Wire {
  static latest: Wire
  sent: ArrayBuffer[] = []
  private readonly resultState = createPlaybackResultState()
  onmessage: ((e: { data: PlaybackReply }) => void) | null = null
  onerror: (() => void) | null = null
  onmessageerror: (() => void) | null = null
  terminate = vi.fn()
  constructor() {
    Wire.latest = this
  }
  postMessage(message: ArrayBuffer, transfer: Transferable[]) {
    expect(transfer).toEqual([message])
    const clone = structuredClone(message, { transfer: [message] })
    const own = new ArrayBuffer(clone.byteLength)
    new Uint8Array(own).set(new Uint8Array(clone))
    this.sent.push(own)
  }
  last() {
    const bytes = this.sent.at(-1)
    if (!bytes) throw new Error("No playback command")
    return decodeBinaryMessage(bytes)
  }
  reply(
    message:
      | PlaybackReply
      | {
          kind: "ack" | "batch"
          sequence: number
          revision: number
          run: number
          batch?: PlaybackBatch
        },
  ) {
    const data =
      !(message instanceof ArrayBuffer) &&
      (message.kind === "ack" || message.kind === "batch")
        ? packPlaybackBatch(
            message.batch ?? null,
            {
              sequence: message.sequence,
              revision: message.revision,
              run: message.run,
              engine: 0,
              job: null,
            },
            this.resultState,
            { position: 0, isStarted: true, nextStepBeat: 1 },
          )
        : (message as PlaybackReply)
    this.onmessage?.({ data })
  }
}
const window = {
  now: 1000,
  anchorTime: 1050,
  anchorBeat: 0,
  tempo: 120,
  lookaheadMs: 100,
  budget: 1024,
}
const batch = {
  events: [],
  rounds: [],
  done: true,
  beat: 0.1,
  toBeat: 0.1,
  ms: 1,
}
const metrics = (): PlaybackWorkerMetrics => ({
  backend: "initializing",
  initializationMs: 0,
  batches: 0,
  workerMs: 0,
  roundTripMs: 0,
  maxRoundTripMs: 0,
  dropped: 0,
  failures: 0,
})
const flush = async () => {
  await Promise.resolve()
  await Promise.resolve()
}
const ready = async () => {
  Wire.latest.reply({ kind: "ready", backend: "typescript", ms: 1 })
  await flush()
  const m = Wire.latest.last()
  Wire.latest.reply({
    kind: "ack",
    sequence: m.sequence,
    revision: m.revision,
    run: m.run,
  })
  await flush()
}
const identity = (m: BinaryIdentity) => ({
  sequence: m.sequence,
  revision: m.revision,
  run: m.run,
})
beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal("structuredClone", ownClone)
  vi.stubGlobal("Worker", Wire)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
describe("playback wire safety", () => {
  it("accepts a transferred binary render once and retains admission credit until dense decoding finishes", async () => {
    const report = metrics(),
      failed = vi.fn(),
      received = vi.fn(),
      client = createPlaybackWorker(createDefaultPatch(), 1, failed, report)
    await ready()
    client.render(window, received)
    await flush()
    const request = Wire.latest.last(),
      events: import("@midiseq/core").EngineEvent[] = Array.from(
        { length: 1024 },
        (_, i) => ({ type: "dot", beat: i / 1024, voice: 0, dot: i }),
      )
    const data = packPlaybackBatch(
      { ...batch, events },
      request,
      createPlaybackResultState(),
      { position: 0, isStarted: true, nextStepBeat: 1 },
    )
    Wire.latest.reply(data as unknown as PlaybackReply)
    await flush()
    client.command({
      kind: "patch",
      patch: { ...createDefaultPatch(), transposeAmt: 7 },
    })
    await flush()
    expect(Wire.latest.sent).toHaveLength(2)
    expect(received).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    await vi.advanceTimersByTimeAsync(1)
    await vi.advanceTimersByTimeAsync(1)
    await flush()
    expect(received).toHaveBeenCalledOnce()
    expect(received.mock.calls[0][0].events).toEqual(events)
    expect(Wire.latest.sent).toHaveLength(3)
    expect(failed).not.toHaveBeenCalled()
    client.dispose()
  })
  it("cancels during dense decode before any notes escape and releases credit for the next run", async () => {
    const failed = vi.fn(),
      old = vi.fn(),
      current = vi.fn(),
      report = metrics(),
      client = createPlaybackWorker(createDefaultPatch(), 1, failed, report)
    await ready()
    client.render(window, old)
    await flush()
    const request = Wire.latest.last(),
      events: import("@midiseq/core").EngineEvent[] = Array.from(
        { length: 1024 },
        (_, i) => ({
          type: "noteOn",
          beat: i / 1024,
          voice: 0,
          note: 60,
          velocity: 64,
          channel: 1,
        }),
      )
    Wire.latest.reply(
      packPlaybackBatch(
        { ...batch, events },
        request,
        createPlaybackResultState(),
        { position: 0, isStarted: true, nextStepBeat: 1 },
      ),
    )
    await flush()
    expect(old).not.toHaveBeenCalled()
    client.cancel()
    client.command({ kind: "stop", beat: 0 })
    client.command({ kind: "start", from: null })
    client.render(window, current)
    await vi.advanceTimersByTimeAsync(1)
    await flush()
    expect(old).not.toHaveBeenCalled()
    expect(Wire.latest.sent).toHaveLength(3)
    const live = Wire.latest.last()
    Wire.latest.reply({ kind: "batch", ...identity(live), batch })
    await flush()
    expect(current).toHaveBeenCalledOnce()
    expect(failed).not.toHaveBeenCalled()
    expect(report.dropped).toBe(1)
    client.dispose()
  })
  it("rejects malformed current replies before notes and never returns their admission credit", async () => {
    const failed = vi.fn(),
      received = vi.fn(),
      client = createPlaybackWorker(createDefaultPatch(), 1, failed, metrics())
    await ready()
    client.render(window, received)
    await flush()
    const request = Wire.latest.last(),
      data = packPlaybackBatch(
        {
          ...batch,
          events: [
            {
              type: "noteOn",
              beat: 0,
              voice: 0,
              note: 60,
              velocity: 64,
              channel: 1,
            },
          ],
        },
        request,
        createPlaybackResultState(),
        { position: 0, isStarted: true, nextStepBeat: 1 },
      )
    new DataView(data).setUint16(4, 99, true)
    Wire.latest.reply(data)
    await flush()
    client.command({ kind: "stop", beat: 0 })
    await flush()
    expect(received).not.toHaveBeenCalled()
    expect(failed).toHaveBeenCalledOnce()
    expect(Wire.latest.terminate).toHaveBeenCalledOnce()
    expect(Wire.latest.sent).toHaveLength(2)
    expect(vi.getTimerCount()).toBe(0)
  })
  it("orders rapid edits and transport records in one packet without resending unchanged patches", async () => {
    const client = createPlaybackWorker(
      createDefaultPatch(),
      1,
      vi.fn(),
      metrics(),
    )
    await ready()
    client.command({ kind: "actions", actions: { hold: true } })
    client.command({ kind: "pause" })
    client.command({ kind: "accent", amount: 30 })
    client.command({ kind: "resume" })
    client.render(window, vi.fn())
    await flush()
    const message = Wire.latest.last()
    expect(message.records.map((r) => r.kind)).toEqual([
      "controls",
      "pause",
      "controls",
      "resume",
      "window",
    ])
    expect(Wire.latest.sent).toHaveLength(2)
    expect(message).toMatchObject({ sequence: 2, revision: 2, run: 0 })
    expect(
      message.records.some((r) => r.kind === "patch" || r.kind === "create"),
    ).toBe(false)
    client.dispose()
  })
  it("drops a stopped run's delayed batch, releases its credit and delivers only the next Play", async () => {
    const report = metrics(),
      client = createPlaybackWorker(createDefaultPatch(), 1, vi.fn(), report)
    await ready()
    const old = vi.fn(),
      current = vi.fn()
    client.render(window, old)
    await flush()
    const obsolete = Wire.latest.last()
    client.cancel()
    client.command({ kind: "stop", beat: 0 })
    client.command({ kind: "start", from: null })
    client.render(window, current)
    Wire.latest.reply({ kind: "batch", ...identity(obsolete), batch })
    await flush()
    const live = Wire.latest.last()
    expect(old).not.toHaveBeenCalled()
    expect(current).not.toHaveBeenCalled()
    Wire.latest.reply({ kind: "batch", ...identity(live), batch })
    await flush()
    expect(current).toHaveBeenCalledOnce()
    expect(report.dropped).toBe(1)
    client.dispose()
  })
  for (const failure of [
    "error",
    "messageerror",
    "timeout",
    "dispose",
  ] as const)
    it(`${failure} releases outstanding work and never delivers late notes`, async () => {
      const failed = vi.fn(),
        received = vi.fn(),
        client = createPlaybackWorker(
          createDefaultPatch(),
          1,
          failed,
          metrics(),
        )
      await ready()
      client.render(window, received)
      await flush()
      const request = Wire.latest.last()
      if (failure === "error") Wire.latest.onerror?.()
      if (failure === "messageerror") Wire.latest.onmessageerror?.()
      if (failure === "timeout") vi.advanceTimersByTime(5000)
      if (failure === "dispose") client.dispose()
      Wire.latest.reply({ kind: "batch", ...identity(request), batch })
      expect(received).not.toHaveBeenCalled()
      expect(Wire.latest.terminate).toHaveBeenCalledOnce()
      expect(failed).toHaveBeenCalledTimes(failure === "dispose" ? 0 : 1)
      expect(vi.getTimerCount()).toBe(0)
    })
})
