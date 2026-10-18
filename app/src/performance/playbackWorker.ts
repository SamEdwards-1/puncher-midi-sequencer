import { createDemoPatch } from "@midiseq/core"
import { OutputRouter } from "../services/OutputRouter"
import { createPlaybackProfile } from "../services/PlaybackWorker"
import { SequencerPlayer } from "../services/SequencerPlayer"
import { createWorkerTicker } from "../services/Ticker"
import { playbackFixture } from "./fixtures"

const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms))

/** Actual player + production worker + router, with a timestamp-capable sink.
 * No hardware/synth latency claim: dispatch lateness is measured on the page.
 */
export const measurePlaybackWorker = async (repeats = 3, durationMs = 2000) => {
  const results = []
  for (const scenario of ["normal", "dense", "edits", "contention"] as const) {
    for (let repeat = 0; repeat < repeats; repeat++) {
      const patch =
        scenario === "normal" ? createDemoPatch() : playbackFixture("fast", 256)
      const router = new OutputRouter()
      let messages = 0
      let late = 0
      let maxLateMs = 0
      let dispatchMs = 0
      router.setAssignment(
        {
          all: [
            {
              send(_bytes, timestamp = performance.now()) {
                const start = performance.now()
                const lateness = start - timestamp
                messages++
                if (lateness > 1) {
                  late++
                  maxLateMs = Math.max(maxLateMs, lateness)
                }
                dispatchMs += performance.now() - start
              },
            },
          ],
          voices: [null, null, null, null],
        },
        performance.now(),
      )
      const player = new SequencerPlayer(patch, router, { seed: 17 })
      player.setSendClock(true)
      // Opt into the per-phase profile; players keep only health fields (#381).
      player.workerMetrics.profile = createPlaybackProfile()
      const start = performance.now()
      player.play()
      // Cold first batch includes startup, module loading, command/patch
      // marshaling and delivery, in addition to the worker's init metric.
      // Page timers can be throttled to 1s in a background headless target.
      // Use the same worker ticker as playback for polling and workload edits.
      const polling = createWorkerTicker(5)
      await new Promise<void>((resolve) =>
        polling.start(() => {
          if (
            player.workerMetrics.batches > 0 ||
            performance.now() - start >= 10000 ||
            player.workerError !== null
          )
            resolve()
        }),
      ).finally(() => polling.dispose())
      const firstBatchMs = performance.now() - start
      if (player.workerError !== null || player.workerMetrics.batches === 0) {
        player.dispose()
        throw new Error(player.workerError ?? "Playback did not initialize")
      }
      const warmStart = performance.now()
      const cold = { ...player.workerMetrics }
      Object.assign(player.workerMetrics, {
        batches: 0,
        workerMs: 0,
        roundTripMs: 0,
        maxRoundTripMs: 0,
      })
      player.stats.reset()
      let edit = 0
      const workload = createWorkerTicker(250)
      workload.start(() => {
        if (scenario === "edits") {
          player.setPatch({
            ...patch,
            tempo: 300 + (++edit % 3) * 40,
            transposeAmt: edit % 12,
          })
          player.setAction("hold", edit % 2 === 0)
          player.setSelectedVoice((edit % 4) as 0 | 1 | 2 | 3)
          player.setAccentAmount(10 + (edit % 30))
        }
        if (scenario === "contention") {
          const until = performance.now() + 120
          while (performance.now() < until) {
            /* deliberate page contention */
          }
        }
      })
      try {
        await wait(durationMs)
      } finally {
        workload.dispose()
      }
      const elapsedMs = performance.now() - warmStart
      results.push({
        scenario,
        repeat,
        firstBatchMs,
        cold,
        elapsedMs,
        edits: edit,
        messages,
        late,
        maxLateMs,
        dispatchMs,
        worker: { ...player.workerMetrics },
        scheduler: player.stats.report(),
      })
      player.dispose()
      await wait(50)
    }
  }
  return { userAgent: navigator.userAgent, repeats, durationMs, results }
}
