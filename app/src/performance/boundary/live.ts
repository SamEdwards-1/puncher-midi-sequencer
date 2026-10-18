import type { EngineEvent } from "@midiseq/core"
import { OutputRouter } from "../../services/OutputRouter"
import { SequencerPlayer } from "../../services/SequencerPlayer"
import { createWorkerTicker } from "../../services/Ticker"
import { benchmarkFixture, editPatch } from "./fixtures"
import { distribution, jsonBytes, PLAN } from "./model"
import {
  addTags,
  inspectPlaybackTransport,
  isPlaybackWorker,
  SERVICE_TRANSPORT_SCHEMA,
  transferOwnership,
  transportCounters,
  validateServiceObservation,
} from "./transportObservation"

export const SCENARIOS = [
  "normal",
  "dense",
  "scalar",
  "drag",
  "contention",
] as const
export type Scenario = (typeof SCENARIOS)[number]

/** All-worker native posts plus shallow playback identities; never stringify binary buffers. */
export function observeLiveWorkers(requirePatch = false) {
  const NativeWorker = window.Worker
  const sentObjects: unknown[] = [],
    receivedObjects: unknown[] = []
  const postMs: number[] = [],
    inspectionMs: number[] = []
  const transport = transportCounters()
  let active = true,
    sentMessages = 0,
    receivedMessages = 0,
    sentArrayBufferBytes = 0,
    receivedArrayBufferBytes = 0,
    pending = 0,
    pendingHighWater = 0,
    binaryPending = 0
  const states = new Map<
    Worker,
    {
      playback: boolean
      run: number
      expected: Map<
        string,
        { revision: number; render: boolean; binary: boolean }
      >
    }
  >()
  class ObservedWorker extends NativeWorker {
    constructor(url: string | URL, options?: WorkerOptions) {
      super(url, options)
      const state = {
        playback: isPlaybackWorker(url),
        run: 0,
        expected: new Map<
          string,
          { revision: number; render: boolean; binary: boolean }
        >(),
      }
      states.set(this, state)
      this.addEventListener("message", ({ data }) => {
        if (!active) return
        receivedMessages++
        if (data instanceof ArrayBuffer)
          receivedArrayBufferBytes += data.byteLength
        else receivedObjects.push(data)
        if (!state.playback) return
        const start = performance.now(),
          info = inspectPlaybackTransport(data, "reply")
        inspectionMs.push(performance.now() - start)
        if ("error" in info) {
          transport.unsupportedMessages++
          return
        }
        transport[info.format === "msqb" ? "binaryReplies" : "objectReplies"]++
        transport.replyRecords += info.records
        transport.replyBinaryBytes += info.bytes ?? 0
        transport.replySnapshotFrames += info.snapshotFrames
        transport.replySnapshotRounds += info.snapshotRounds
        addTags(transport.replyTags, info.tags)
        if (
          info.sequence === undefined ||
          info.revision === undefined ||
          info.run === undefined
        )
          return
        const key = `${info.run}:${info.sequence}`,
          expected = state.expected.get(key)
        if (info.run !== state.run) transport.runMismatchReplies++
        const resync = info.format === "object" && !!info.tags.resync
        if (!expected || (!resync && expected.revision !== info.revision)) {
          transport.identityMismatchReplies++
          return
        }
        if (expected.render) pending--
        if (expected.binary) binaryPending--
        state.expected.delete(key)
      })
    }
    postMessage(
      data: unknown,
      options?: StructuredSerializeOptions | Transferable[],
    ) {
      const state = states.get(this),
        bytes = data instanceof ArrayBuffer ? data.byteLength : null
      const inspectAt = performance.now()
      const info =
        active && state?.playback
          ? inspectPlaybackTransport(data, "send")
          : null
      const transferred =
        info && !("error" in info) ? transferOwnership(data, options) : false
      if (info) inspectionMs.push(performance.now() - inspectAt)
      const start = performance.now()
      // Dispatch unchanged exactly once even when observation is unsupported.
      if (Array.isArray(options)) super.postMessage(data, options)
      else super.postMessage(data, options)
      const nativeMs = performance.now() - start
      if (!active) return
      sentMessages++
      postMs.push(nativeMs)
      if (bytes === null) sentObjects.push(data)
      else sentArrayBufferBytes += bytes
      if (!info || !state) return
      if ("error" in info) {
        transport.unsupportedMessages++
        return
      }
      transport[info.format === "msqb" ? "binaryPackets" : "objectPackets"]++
      transport.commandRecords += info.records
      transport.patchCommands += info.patches
      transport.renderCommands += info.renders
      addTags(transport.commandTags, info.tags)
      if (info.format === "msqb") {
        transport.binaryBytes += info.bytes ?? 0
        if (transferred === true) transport.transferredBinaryPackets++
        else if (transferred === false) transport.clonedBinaryPackets++
        const detached = data instanceof ArrayBuffer && data.byteLength === 0
        if (detached) transport.detachedBinaryPackets++
        if (transferred === null || transferred !== detached)
          transport.ownershipFailures++
      }
      if (
        info.sequence === undefined ||
        info.revision === undefined ||
        info.run === undefined
      ) {
        transport.unsupportedMessages++
        return
      }
      const key = `${info.run}:${info.sequence}`
      state.run = Math.max(state.run, info.run)
      // Legacy controls have no ack contract. Retain only render expectations;
      // binary packets all acknowledge their outer sequence/run/revision.
      if (info.format === "msqb" || info.renders) {
        if (state.expected.has(key)) {
          transport.unsupportedMessages++
          return
        }
        state.expected.set(key, {
          revision: info.revision,
          render: info.renders > 0,
          binary: info.format === "msqb",
        })
        if (info.renders) {
          pending++
          pendingHighWater = Math.max(pendingHighWater, pending)
        }
        if (info.format === "msqb") {
          binaryPending++
          transport.pendingBinaryPacketHighWater = Math.max(
            transport.pendingBinaryPacketHighWater,
            binaryPending,
          )
        }
      }
    }
  }
  window.Worker = ObservedWorker as typeof Worker
  return {
    restore: () => {
      active = false
      window.Worker = NativeWorker
    },
    report: () => {
      active = false
      const result = {
        schema: SERVICE_TRANSPORT_SCHEMA,
        sentMessages,
        receivedMessages,
        sentObjectJSONShapeBytes: sentObjects.reduce<number>(
          (n, data) => n + jsonBytes(data),
          0,
        ),
        receivedObjectJSONShapeBytes: receivedObjects.reduce<number>(
          (n, data) => n + jsonBytes(data),
          0,
        ),
        sentArrayBufferBytes,
        receivedArrayBufferBytes,
        postMs: distribution(postMs),
        inspectionMs: optionalDistribution(inspectionMs),
        pendingRenderHighWater: pendingHighWater,
        pendingAtEnd: pending,
        transport,
        nativeObjectWireBytes: null,
        mainDecodeMs: null,
        mainDispatchMs: null,
      }
      validateServiceObservation(result, requirePatch)
      return result
    },
  }
}

const optionalDistribution = (samples: number[]) =>
  samples.length
    ? distribution(samples)
    : { count: 0, p50: null, p95: null, p99: null, max: null }

export async function runLive(scenario: Scenario) {
  const visibilityAtStart = document.visibilityState
  const audit = observeLiveWorkers(scenario === "scalar" || scenario === "drag")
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
