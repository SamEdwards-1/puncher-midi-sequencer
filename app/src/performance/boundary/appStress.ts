import { createDemoPatch, type PatchJSON } from "@midiseq/core"
import type RootStore from "../../stores/RootStore"
import { distribution, jsonBytes, PLAN } from "./model"
import {
  addTags,
  inspectPlaybackTransport,
  isPlaybackWorker,
  TRANSPORT_SCHEMA,
  transferOwnership,
  transportCounters,
  validateTransportObservation,
} from "./transportObservation"

export const APP_STRESS_PLAN = {
  schema: PLAN.schema,
  transportSchema: TRANSPORT_SCHEMA,
  points: [2, 256],
  edits: 256,
  cadenceMs: 8,
  warmupMs: 500,
  drainMs: 250,
  seed: PLAN.seed,
  viewport: [1440, 900, 1],
} as const
export const continuousFixture = (points: 2 | 256): PatchJSON => {
  const patch = createDemoPatch()
  return {
    ...patch,
    name: `boundary-app-64x${points}`,
    steps: patch.steps.map((step, index) => ({
      ...step,
      envelopes: [
        {
          id: index + 1,
          cc: 1,
          channel: 1,
          shape: "steps",
          points: Array.from({ length: points }, (_, point) => ({
            time: (point * 4) / points,
            value: 64,
          })),
        },
      ],
    })),
  }
}
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const optional = (values: number[]) =>
  values.length
    ? distribution(values)
    : { count: 0, p50: null, p95: null, p99: null, max: null }

export function attachAppStress(root: RootStore) {
  const info = {
    production: import.meta.env.PROD,
    backend: import.meta.env.VITE_PLAYBACK_ENGINE,
    userAgent: navigator.userAgent,
    plan: APP_STRESS_PLAN,
  }
  async function run(
    points: 2 | 256,
    editCount: number = APP_STRESS_PLAN.edits,
    cadenceMs: number = APP_STRESS_PLAN.cadenceMs,
  ) {
    if (
      !Number.isInteger(editCount) ||
      editCount < 1 ||
      !Number.isFinite(cadenceMs) ||
      cadenceMs < 1
    )
      throw new Error("Invalid stress duration/cadence")
    root.autoSave.stop()
    root.player.stop()
    // Only this benchmark build gets a deterministic resident player seed.
    if (!Object.hasOwn(root.player, "seed"))
      throw new Error("Player seed hook changed")
    ;(root.player as unknown as { seed: number }).seed = APP_STRESS_PLAN.seed
    root.sequencerStore.patch = continuousFixture(points)
    if (root.sequencerStore.patch.steps.length !== 64)
      throw new Error("Expected 64 stored steps")
    await wait(500)
    const Native = window.Worker
    const sends: number[] = [],
      gaps: number[] = [],
      frames: number[] = []
    let active = false,
      unsupported = false,
      sequence = 0,
      staleReplies = 0,
      supersededRenders = 0,
      revisionLagHighWater = 0,
      messages = 0,
      replies = 0,
      pendingHighWater = 0
    const transport = transportCounters(),
      inspectionMs: number[] = []
    let lastObjectPatchPacket: unknown = null
    const states = new Map<
      Worker,
      {
        playback: boolean
        revision: number
        replied: number
        run: number
        pending: Map<string, number>
        binary: Map<string, number>
      }
    >()
    class ObservedWorker extends Native {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options)
        const state = {
          playback: isPlaybackWorker(url),
          revision: 0,
          replied: 0,
          run: 0,
          pending: new Map<string, number>(),
          binary: new Map<string, number>(),
        }
        states.set(this, state)
        this.addEventListener("message", ({ data }) => {
          if (active) replies++ // Retain the original all-worker reply count.
          if (!state.playback) return
          const start = performance.now(),
            info = inspectPlaybackTransport(data, "reply")
          if (active) inspectionMs.push(performance.now() - start)
          if ("error" in info) {
            unsupported = true
            if (active) transport.unsupportedMessages++
            return
          }
          if (active) {
            transport[
              info.format === "msqb" ? "binaryReplies" : "objectReplies"
            ]++
            transport.replyRecords += info.records
            transport.replyBinaryBytes += info.bytes ?? 0
            transport.replySnapshotFrames += info.snapshotFrames
            transport.replySnapshotRounds += info.snapshotRounds
            addTags(transport.replyTags, info.tags)
          }
          if (
            info.sequence === undefined ||
            info.run === undefined ||
            info.revision === undefined
          )
            return
          const key = `${info.run}:${info.sequence}`
          if (active && info.run !== state.run) transport.runMismatchReplies++
          const rendered =
            info.format === "object" ? !!info.tags.batch : !!info.tags[41]
          if (rendered && active && info.revision < state.revision)
            staleReplies++
          const expected = state.pending.get(key) ?? state.binary.get(key)
          const resync = info.format === "object" && !!info.tags.resync
          // Resync reports the worker's resident revision instead of echoing the
          // request, so it releases credit without certifying an applied revision.
          if (
            expected === undefined ||
            (!resync && info.revision !== expected)
          ) {
            if (active) transport.identityMismatchReplies++
            return
          }
          // Exact ack/render identity is required before pressure/credit changes.
          if (!resync && info.run === state.run)
            state.replied = Math.max(state.replied, info.revision)
          state.pending.delete(key)
          state.binary.delete(key)
        })
      }
      postMessage(
        data: unknown,
        options?: StructuredSerializeOptions | Transferable[],
      ) {
        const state = states.get(this)
        const inspectAt = performance.now()
        const info = state?.playback
          ? inspectPlaybackTransport(data, "send")
          : null
        const transferred =
          info && !("error" in info) ? transferOwnership(data, options) : false
        if (active && info) inspectionMs.push(performance.now() - inspectAt)
        const start = performance.now()
        // Forward exactly once with the original object/options; observer failure never blocks dispatch.
        if (Array.isArray(options)) super.postMessage(data, options)
        else super.postMessage(data, options)
        const nativeMs = performance.now() - start
        if (!state || !info) return
        if ("error" in info) {
          unsupported = true
          if (active) transport.unsupportedMessages++
          return
        }
        if (
          info.sequence === undefined ||
          info.revision === undefined ||
          info.run === undefined
        ) {
          unsupported = true
          if (active) transport.unsupportedMessages++
          return
        }
        const key = `${info.run}:${info.sequence}`
        const ownershipFailure =
          info.format === "msqb" &&
          (transferred === null ||
            transferred !==
              (data instanceof ArrayBuffer && data.byteLength === 0))
        if (ownershipFailure) unsupported = true
        if (active) {
          messages++
          transport[
            info.format === "msqb" ? "binaryPackets" : "objectPackets"
          ]++
          transport.commandRecords += info.records
          transport.patchCommands += info.patches
          transport.renderCommands += info.renders
          addTags(transport.commandTags, info.tags)
          if (info.format === "msqb") {
            transport.binaryBytes += info.bytes ?? 0
            if (transferred === true) transport.transferredBinaryPackets++
            else if (transferred === false) transport.clonedBinaryPackets++
            if (data instanceof ArrayBuffer && data.byteLength === 0)
              transport.detachedBinaryPackets++
            if (ownershipFailure) transport.ownershipFailures++
          } else if (info.patches) lastObjectPatchPacket = data
        }
        if (info.patches) {
          if (active) {
            supersededRenders += [...state.pending.values()].filter(
              (revision) =>
                revision >= state.revision &&
                revision < (info.revision as number),
            ).length
            revisionLagHighWater = Math.max(
              revisionLagHighWater,
              info.revision - state.replied,
            )
            sends.push(nativeMs)
          }
        }
        state.run = Math.max(state.run, info.run)
        state.revision = Math.max(state.revision, info.revision)
        if (info.renders) {
          state.pending.set(key, info.revision)
          if (active)
            pendingHighWater = Math.max(pendingHighWater, state.pending.size)
        }
        if (info.format === "msqb") {
          state.binary.set(key, info.revision)
          if (active)
            transport.pendingBinaryPacketHighWater = Math.max(
              transport.pendingBinaryPacketHighWater,
              state.binary.size,
            )
        }
      }
    }
    window.Worker = ObservedWorker as typeof Worker
    let frame = 0,
      previousFrame: number | null = null
    const onFrame = (now: number) => {
      if (active && previousFrame !== null) frames.push(now - previousFrame)
      previousFrame = now
      frame = requestAnimationFrame(onFrame)
    }
    frame = requestAnimationFrame(onFrame)
    try {
      const playAt = performance.now()
      root.player.play()
      while (root.player.workerMetrics.batches === 0) {
        if (root.player.workerError) throw new Error(root.player.workerError)
        if (performance.now() - playAt > 10000)
          throw new Error(
            "App stress startup deadline: " +
              JSON.stringify({
                worker: root.player.workerMetrics,
                playing: root.player.isPlaying,
                paused: root.player.isPaused,
                patch: root.sequencerStore.patch.name,
              }),
          )
        await wait(5)
      }
      const firstBatchMs = performance.now() - playAt
      await wait(APP_STRESS_PLAN.warmupMs)
      const roundsBefore = root.player.roundStats.report()
      root.player.stats.reset()
      root.player.roundStats.reset()
      const workerBefore = { ...root.player.workerMetrics }
      const progress: object[] = []
      const snapshot = () => ({
        atMs: performance.now() - start,
        edits: sequence,
        workerBatches: root.player.workerMetrics.batches - workerBefore.batches,
        workerDropped: root.player.workerMetrics.dropped - workerBefore.dropped,
        scheduler: root.player.stats.report(),
        rounds: root.player.roundStats.report(),
        staleReplies,
        supersededRenders,
        revisionLagHighWater,
      })
      const start = performance.now()
      const visibilityAtStart = document.visibilityState
      let previousEdit: number | null = null
      active = true
      previousFrame = null
      await new Promise<void>((resolve, reject) => {
        const timer = setInterval(() => {
          try {
            const now = performance.now()
            if (previousEdit !== null) gaps.push(now - previousEdit)
            previousEdit = now
            const patch = root.sequencerStore.patch
            const step = patch.steps[0],
              envelope = step.envelopes[0]
            sequence++
            // Same actual store-reaction commit path as the October app audit.
            root.sequencerStore.patch = {
              ...patch,
              steps: patch.steps.map((step, index) =>
                index
                  ? step
                  : {
                      ...step,
                      envelopes: [
                        {
                          ...envelope,
                          points: envelope.points.map((point, index) =>
                            index ? point : { ...point, value: sequence % 128 },
                          ),
                        },
                      ],
                    },
              ),
            }
            if (sequence % 32 === 0) progress.push(snapshot())
            if (root.player.workerError)
              throw new Error(root.player.workerError)
            if (sequence === editCount) {
              clearInterval(timer)
              resolve()
            }
          } catch (error) {
            clearInterval(timer)
            reject(error)
          }
        }, cadenceMs)
      })
      // Freeze scheduling/queue observations while the stream is still active.
      const whileEditing = snapshot()
      const elapsedMs = performance.now() - start
      active = false
      const workerAtEnd = { ...root.player.workerMetrics }
      const framesAtEnd = optional(frames)
      await wait(APP_STRESS_PLAN.drainMs)
      const afterDrain = snapshot()
      if (root.player.workerError) throw new Error(root.player.workerError)
      if (unsupported)
        throw new Error("Unsupported playback transport observation")
      validateTransportObservation(transport)
      return {
        points,
        firstBatchMs,
        edits: sequence,
        requestedCadenceMs: cadenceMs,
        elapsedMs,
        visibilityAtStart,
        visibilityAtEnd: document.visibilityState,
        patchJSONShapeBytes: jsonBytes(root.sequencerStore.patch),
        synchronousPatchPostMs: optional(sends),
        totalPatchPostMs: sends.reduce((sum, ms) => sum + ms, 0),
        actualEditIntervalsMs: optional(gaps),
        frameIntervalsMs: framesAtEnd,
        workerBefore,
        roundsBefore,
        workerAtEnd,
        whileEditing,
        afterDrain,
        progress,
        traffic: {
          playbackMessages: messages,
          transport: {
            ...transport,
            inspectionMs: optional(inspectionMs),
            lastObjectPatchPacketJSONShapeBytes:
              lastObjectPatchPacket === null
                ? null
                : jsonBytes(lastObjectPatchPacket),
          },
          observedWorkerReplies: replies,
          pendingRenderHighWater: pendingHighWater,
          revisionLagHighWater,
          supersededRenders,
          staleReplies,
          exactCommandQueueDepth: null,
        },
        finalValue:
          root.sequencerStore.patch.steps[0].envelopes[0].points[0].value,
      }
    } finally {
      active = false
      root.player.stop()
      cancelAnimationFrame(frame)
      window.Worker = Native
    }
  }
  Object.assign(window, { boundaryAppStress: { info, run } })
}
