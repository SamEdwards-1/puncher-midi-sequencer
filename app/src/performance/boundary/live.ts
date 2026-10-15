import type { EngineEvent } from "@midiseq/core"
import { OutputRouter } from "../../services/OutputRouter"
import { SequencerPlayer } from "../../services/SequencerPlayer"
import { createWorkerTicker } from "../../services/Ticker"
import { benchmarkFixture, editPatch } from "./fixtures"
import { distribution, jsonBytes, PLAN } from "./model"

export const SCENARIOS = [
  "normal",
  "dense",
  "scalar",
  "drag",
  "contention",
] as const
export type Scenario = (typeof SCENARIOS)[number]

/** Test-page-only observer. Size objects after playback: JSON bytes are a
 * reproducible shape size, NOT native structured-clone wire bytes (unexposed).
 * Native postMessage wall time includes sender-side clone work and scheduling.
 */
function observeWorkers() {
  const NativeWorker = window.Worker
  const sent: unknown[] = [],
    received: unknown[] = []
  const postMs: number[] = []
  let pending = 0,
    pendingHighWater = 0
  class ObservedWorker extends NativeWorker {
    constructor(url: string | URL, options?: WorkerOptions) {
      super(url, options)
      this.addEventListener("message", ({ data }) => {
        received.push(data)
        if (data?.kind === "batch") pending = Math.max(0, pending - 1)
      })
    }
    postMessage(
      data: unknown,
      options?: StructuredSerializeOptions | Transferable[],
    ) {
      sent.push(data)
      if ((data as { command?: { kind?: string } })?.command?.kind === "render")
        pendingHighWater = Math.max(pendingHighWater, ++pending)
      const start = performance.now()
      if (Array.isArray(options)) super.postMessage(data, options)
      else super.postMessage(data, options)
      postMs.push(performance.now() - start)
    }
  }
  window.Worker = ObservedWorker as typeof Worker
  return {
    restore: () => {
      window.Worker = NativeWorker
    },
    report: () => ({
      sentMessages: sent.length,
      receivedMessages: received.length,
      sentObjectJSONBytes: sent.reduce<number>(
        (n, data) => n + jsonBytes(data),
        0,
      ),
      receivedObjectJSONBytes: received.reduce<number>(
        (n, data) => n + jsonBytes(data),
        0,
      ),
      postMs: distribution(postMs),
      pendingRenderHighWater: pendingHighWater,
      pendingAtEnd: pending,
      nativeObjectWireBytes: null,
    }),
  }
}

const optionalDistribution = (samples: number[]) =>
  samples.length
    ? distribution(samples)
    : { count: 0, p50: null, p95: null, p99: null, max: null }

export async function runLive(scenario: Scenario) {
  const visibilityAtStart = document.visibilityState
  const audit = observeWorkers()
  let patch = benchmarkFixture(scenario === "normal" ? "sparse" : "dense")
  let messages = 0,
    late = 0,
    maxLateMs = 0,
    routeMs = 0
  class MeasuredRouter extends OutputRouter {
    route(event: EngineEvent, timestamp: number) {
      const start = performance.now()
      super.route(event, timestamp)
      routeMs += performance.now() - start
    }
  }
  const router = new MeasuredRouter()
  router.setAssignment(
    {
      all: [
        {
          send(_data: number[], timestamp = performance.now()) {
            const lag = performance.now() - timestamp
            messages++
            if (lag > 1) {
              late++
              maxLateMs = Math.max(maxLateMs, lag)
            }
          },
        },
      ],
      voices: [null, null, null, null],
    },
    performance.now(),
  )
  const player = new SequencerPlayer(patch, router, { seed: PLAN.seed })
  player.setSendClock(true)
  const poll = createWorkerTicker(5)
  const frames: number[] = [],
    inputDelay: number[] = []
  let frame = 0,
    lastFrame: number | null = null,
    ticks = 0
  const nextFrame = (now: number) => {
    if (lastFrame !== null) frames.push(now - lastFrame)
    lastFrame = now
    frame = requestAnimationFrame(nextFrame)
  }
  frame = requestAnimationFrame(nextFrame)
  try {
    const started = performance.now()
    player.play()
    await new Promise<void>((resolve, reject) =>
      poll.start(() => {
        if (player.workerError) reject(new Error(player.workerError))
        else if (player.workerMetrics.batches > 0) resolve()
        else if (performance.now() - started > 10000)
          reject(new Error("Live initialization deadline"))
      }),
    )
    poll.dispose()
    const firstBatchMs = performance.now() - started
    const cold = { ...player.workerMetrics }
    Object.assign(player.workerMetrics, {
      batches: 0,
      workerMs: 0,
      roundTripMs: 0,
      maxRoundTripMs: 0,
    })
    player.stats.reset()
    const workload = createWorkerTicker(PLAN.liveTickMs)
    const warmStart = performance.now()
    try {
      await new Promise<void>((resolve) =>
        workload.start(() => {
          ticks++
          const requested = performance.now()
          setTimeout(() => inputDelay.push(performance.now() - requested), 0)
          if (scenario === "scalar" || scenario === "drag") {
            patch = editPatch(patch, scenario, ticks)
            player.setPatch(patch)
          }
          if (scenario === "contention") {
            const until = performance.now() + PLAN.contentionMs
            while (performance.now() < until) {
              /* controlled busy interval */
            }
          }
          if (ticks === PLAN.liveTicks) resolve()
        }),
      )
    } finally {
      workload.dispose()
    }
    // Drain the final zero-delay input probe and settle queued edits/batches.
    await new Promise((resolve) => setTimeout(resolve, 250))
    if (player.workerError) throw new Error(player.workerError)
    return {
      scenario,
      visibilityAtStart,
      visibilityAtEnd: document.visibilityState,
      firstBatchMs,
      cold,
      ticks,
      elapsedMs: performance.now() - warmStart,
      messages,
      late,
      maxLateMs,
      routeMs,
      worker: { ...player.workerMetrics },
      rounds: player.roundStats.report(),
      scheduler: player.stats.report(),
      frameIntervalsMs: optionalDistribution(frames),
      syntheticInputDelayMs: optionalDistribution(inputDelay),
      audit: audit.report(),
    }
  } finally {
    poll.dispose()
    player.dispose()
    cancelAnimationFrame(frame)
    audit.restore()
  }
}
