import { createDemoPatch } from "@midiseq/core"
import { afterEach, expect, it, vi } from "vitest"
import type RootStore from "../../stores/RootStore"
import { attachAppStress } from "./appStress"

function packet(tag = 18) {
  const buffer = new ArrayBuffer(80),
    view = new DataView(buffer)
  view.setUint32(0, 0x4251534d, true)
  view.setUint16(4, 1, true)
  view.setUint16(6, 1, true)
  view.setUint32(8, 80, true)
  view.setUint32(12, 1, true)
  for (const [at, value] of [
    [16, 2],
    [24, 1],
    [32, 0],
    [40, -1],
    [48, 0],
  ])
    view.setFloat64(at, value, true)
  view.setUint16(64, tag, true)
  view.setUint32(68, 8, true)
  return buffer
}
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
it.each([
  false,
  true,
])("counts binary patch packets before detachment and preserves native dispatch (unsupported=%s)", async (unsupported) => {
  vi.useFakeTimers()
  const posted: unknown[] = []
  class Native {
    addEventListener() {}
    postMessage(
      data: unknown,
      options?: Transferable[] | StructuredSerializeOptions,
    ) {
      posted.push(data)
      const transfer = Array.isArray(options)
        ? options
        : (options?.transfer ?? [])
      structuredClone(data, { transfer })
    }
  }
  vi.stubGlobal("Worker", Native)
  let worker: Worker,
    patch = createDemoPatch()
  const store = {
    get patch() {
      return patch
    },
    set patch(value) {
      patch = value
      if (worker) {
        const buffer = packet(unsupported ? 999 : 18)
        worker.postMessage(buffer, [buffer])
      }
    },
  }
  const metrics = { batches: 0, dropped: 0, failures: 0, backend: "typescript" }
  const stats = { reset() {}, report: () => ({ failures: 0, ticks: 0 }) }
  const root = {
    autoSave: { stop() {} },
    sequencerStore: store,
    player: {
      seed: 17,
      stats,
      roundStats: stats,
      workerMetrics: metrics,
      workerError: null,
      isPlaying: true,
      isPaused: false,
      stop() {},
      play() {
        worker = new Worker(
          new URL("/assets/playback.worker-test.js", location.href),
        )
        metrics.batches++
      },
    },
  } as unknown as RootStore
  attachAppStress(root)
  const run = (
    window as unknown as {
      boundaryAppStress: {
        run(
          points: number,
          edits: number,
          cadence: number,
        ): Promise<{
          traffic: {
            playbackMessages: number
            transport: {
              binaryPackets: number
              binaryBytes: number
              detachedBinaryPackets: number
            }
          }
        }>
      }
    }
  ).boundaryAppStress.run(2, 1, 1)
  const result = run.then(
    (value) => ({ value }),
    (error) => ({ error }),
  )
  await vi.advanceTimersByTimeAsync(2000)
  const outcome = await result
  expect(posted).toHaveLength(1)
  expect((posted[0] as ArrayBuffer).byteLength).toBe(0)
  if (unsupported) {
    expect("error" in outcome ? String(outcome.error) : "").toMatch(
      /Unsupported playback transport/,
    )
  } else {
    expect(
      "value" in outcome ? outcome.value.traffic : undefined,
    ).toMatchObject({
      playbackMessages: 1,
      transport: {
        binaryPackets: 1,
        binaryBytes: 80,
        detachedBinaryPackets: 1,
      },
    })
  }
})
