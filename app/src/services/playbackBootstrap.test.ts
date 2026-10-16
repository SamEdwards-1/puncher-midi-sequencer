import { createDefaultPatch } from "@midiseq/core"
import { afterEach, describe, expect, it, vi } from "vitest"
import {
  MAX_PLAYBACK_BOOTSTRAP_CALLS,
  type PlaybackWorkerMetrics,
} from "./PlaybackWorker"

afterEach(() => {
  vi.doUnmock("./PlaybackWorkerClient")
  vi.resetModules()
  vi.useRealTimers()
})
const setup = async () => {
  const wire = {
    command: vi.fn(),
    render: vi.fn(),
    cancel: vi.fn(),
    dispose: vi.fn(),
  }
  const factory = vi.fn(() => wire)
  vi.doMock("./PlaybackWorkerClient", () => ({
    createPlaybackWorkerClient: factory,
  }))
  const { createPlaybackWorker } =
    await vi.importActual<typeof import("./PlaybackWorker")>("./PlaybackWorker")
  const failed = vi.fn()
  const metrics: PlaybackWorkerMetrics = {
    backend: "initializing",
    initializationMs: 0,
    batches: 0,
    workerMs: 0,
    roundTripMs: 0,
    maxRoundTripMs: 0,
    dropped: 0,
    failures: 0,
  }
  return { createPlaybackWorker, wire, factory, failed, metrics }
}
describe("lazy playback startup", () => {
  it("preserves active commands through the deferred client download", async () => {
    const { createPlaybackWorker, wire, factory, failed, metrics } =
      await setup()
    const client = createPlaybackWorker(
      createDefaultPatch(),
      1,
      failed,
      metrics,
    )
    client.command({ kind: "actions", actions: { hold: true } })
    client.command({ kind: "start", from: 2 })
    client.command({ kind: "accent", amount: 30 })
    expect(factory).not.toHaveBeenCalled()
    await vi.waitFor(() => expect(factory).toHaveBeenCalledOnce())
    expect(wire.command.mock.calls.map(([command]) => command.kind)).toEqual([
      "actions",
      "start",
      "accent",
    ])
    client.dispose()
  })
  for (const command of ["cancel", "dispose"] as const) {
    it(`${command} during download prevents a worker from starting later`, async () => {
      const { createPlaybackWorker, factory, failed, metrics } = await setup()
      const client = createPlaybackWorker(
        createDefaultPatch(),
        1,
        failed,
        metrics,
      )
      client.command({ kind: "start", from: null })
      client[command]()
      await import("./PlaybackWorkerClient")
      await Promise.resolve()
      expect(factory).not.toHaveBeenCalled()
      expect(failed).not.toHaveBeenCalled()
    })
  }
  it("reports a failed client download and drops buffered transport work", async () => {
    const { createPlaybackWorker, failed, metrics } = await setup()
    vi.doMock("./PlaybackWorkerClient", () => {
      throw new Error("lazy download failed")
    })
    const client = createPlaybackWorker(
      createDefaultPatch(),
      1,
      failed,
      metrics,
    )
    client.command({ kind: "start", from: null })
    await vi.waitFor(() => expect(failed).toHaveBeenCalledOnce())
    expect(failed.mock.calls[0][0]).toEqual(expect.any(String))
    expect(metrics.failures).toBe(1)
    client.dispose()
  })
  it("replays every startup edit in order so the client coalesces them", async () => {
    const { createPlaybackWorker, wire, metrics, failed } = await setup()
    const patch = createDefaultPatch(),
      client = createPlaybackWorker(patch, 1, failed, metrics)
    let latest = patch
    for (let i = 0; i < 100; i++) {
      latest = { ...latest, transposeAmt: i % 24 }
      client.command({ kind: "patch", patch: latest })
    }
    await vi.waitFor(() => expect(wire.command).toHaveBeenCalledTimes(100))
    expect(wire.command).toHaveBeenLastCalledWith({
      kind: "patch",
      patch: latest,
    })
    expect(failed).not.toHaveBeenCalled()
    client.dispose()
  })
  it("fails closed at the startup buffer cap before creating a worker", async () => {
    const { createPlaybackWorker, factory, metrics, failed } = await setup()
    const client = createPlaybackWorker(
      createDefaultPatch(),
      1,
      failed,
      metrics,
    )
    for (let i = 0; i <= MAX_PLAYBACK_BOOTSTRAP_CALLS; i++)
      client.command({ kind: "actions", actions: { hold: !!(i % 2) } })
    expect(failed).toHaveBeenCalledOnce()
    await import("./PlaybackWorkerClient")
    await Promise.resolve()
    expect(factory).not.toHaveBeenCalled()
    client.dispose()
  })
})
