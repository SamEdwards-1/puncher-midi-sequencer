import { createDefaultPatch } from "@midiseq/core"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { PlaybackWorkerMetrics } from "./PlaybackWorker"
import { createPlaybackWorkerClient as createPlaybackWorker } from "./PlaybackWorkerClient"
import {
  PLAYBACK_PROTOCOL,
  type PlaybackMessage,
  type PlaybackReply,
} from "./playbackProtocol"

class Wire {
  static latest: Wire
  onmessage: ((event: { data: PlaybackReply }) => void) | null = null
  onerror: (() => void) | null = null
  onmessageerror: (() => void) | null = null
  sent: PlaybackMessage[] = []
  terminate = vi.fn()
  constructor() {
    Wire.latest = this
  }
  postMessage(message: PlaybackMessage) {
    this.sent.push(structuredClone(message))
  }
  last() {
    const message = this.sent.at(-1)
    if (message === undefined) throw new Error("No playback command")
    return message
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
beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal("Worker", Wire)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
describe("playback wire safety", () => {
  it("orders rapid edits and transport commands without resending unchanged patches", () => {
    const client = createPlaybackWorker(
      createDefaultPatch(),
      1,
      vi.fn(),
      metrics(),
    )
    client.command({ kind: "actions", actions: { hold: true } })
    client.command({ kind: "pause" })
    client.command({ kind: "accent", amount: 30 })
    client.command({ kind: "resume" })
    client.render(window, vi.fn())
    expect(
      Wire.latest.sent.map((m) => [
        m.version,
        m.sequence,
        m.revision,
        m.command.kind,
      ]),
    ).toEqual([
      [PLAYBACK_PROTOCOL, 1, 0, "init"],
      [PLAYBACK_PROTOCOL, 2, 1, "actions"],
      [PLAYBACK_PROTOCOL, 3, 1, "pause"],
      [PLAYBACK_PROTOCOL, 4, 2, "accent"],
      [PLAYBACK_PROTOCOL, 5, 2, "resume"],
      [PLAYBACK_PROTOCOL, 6, 2, "render"],
    ])
    expect(Wire.latest.sent.slice(1).some((m) => "patch" in m.command)).toBe(
      false,
    )
    client.dispose()
  })
  it("drops a stopped run's delayed batch even after another Play", () => {
    const report = metrics()
    const client = createPlaybackWorker(
      createDefaultPatch(),
      1,
      vi.fn(),
      report,
    )
    const old = vi.fn()
    const current = vi.fn()
    client.render(window, old)
    const obsolete = Wire.latest.last()
    client.cancel()
    client.command({ kind: "stop", beat: 0 })
    client.command({ kind: "start", from: null })
    client.render(window, current)
    const live = Wire.latest.last()
    Wire.latest.reply({ kind: "batch", ...obsolete, batch })
    expect(old).not.toHaveBeenCalled()
    expect(current).not.toHaveBeenCalled()
    Wire.latest.reply({ kind: "batch", ...live, batch })
    expect(current).toHaveBeenCalledOnce()
    expect(report.dropped).toBe(1)
    client.dispose()
  })
  for (const failure of [
    "error",
    "messageerror",
    "timeout",
    "dispose",
  ] as const) {
    it(`${failure} releases an outstanding render and never delivers late notes`, () => {
      const failed = vi.fn()
      const received = vi.fn()
      const client = createPlaybackWorker(
        createDefaultPatch(),
        1,
        failed,
        metrics(),
      )
      client.render(window, received)
      const request = Wire.latest.last()
      if (failure === "error") Wire.latest.onerror?.()
      if (failure === "messageerror") Wire.latest.onmessageerror?.()
      if (failure === "timeout") vi.advanceTimersByTime(5000)
      if (failure === "dispose") client.dispose()
      Wire.latest.reply({ kind: "batch", ...request, batch })
      expect(received).not.toHaveBeenCalled()
      expect(Wire.latest.terminate).toHaveBeenCalledOnce()
      expect(failed).toHaveBeenCalledTimes(failure === "dispose" ? 0 : 1)
      expect(vi.getTimerCount()).toBe(0)
    })
  }
})
