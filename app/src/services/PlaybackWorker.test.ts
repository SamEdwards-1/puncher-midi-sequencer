import {
  type BinaryIdentity,
  createDefaultPatch,
  decodeBinaryMessage,
} from "@midiseq/core"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { PlaybackWorkerMetrics } from "./PlaybackWorker"
import { createPlaybackWorkerClient as createPlaybackWorker } from "./PlaybackWorkerClient"
import type { PlaybackReply } from "./playbackProtocol"

class Wire {
  static latest: Wire
  sent: ArrayBuffer[] = []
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
  reply(message: PlaybackReply) {
    this.onmessage?.({ data: message })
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
  vi.stubGlobal("Worker", Wire)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
describe("playback wire safety", () => {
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
