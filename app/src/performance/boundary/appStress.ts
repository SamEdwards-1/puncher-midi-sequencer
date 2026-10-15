import { createDemoPatch, type PatchJSON } from "@midiseq/core"
import type RootStore from "../../stores/RootStore"
import { distribution, jsonBytes, PLAN } from "./model"

export const APP_STRESS_PLAN = {
  schema: PLAN.schema,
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
      sequence = 0,
      staleReplies = 0,
      supersededRenders = 0,
      revisionLagHighWater = 0,
      messages = 0,
      replies = 0,
      pendingHighWater = 0
    const states = new Map<
      Worker,
      { revision: number; replied: number; pending: Map<number, number> }
    >()
    class ObservedWorker extends Native {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options)
        states.set(this, { revision: 0, replied: 0, pending: new Map() })
        this.addEventListener("message", ({ data }) => {
          if (active) replies++
          if (data?.kind === "batch") {
            const state = states.get(this)
            if (!state) throw new Error("Missing worker state")
            if (active && data.revision < state.revision) staleReplies++
            state.replied = Math.max(state.replied, data.revision)
            state.pending.delete(data.sequence)
          }
        })
      }
      postMessage(
        data: unknown,
        options?: StructuredSerializeOptions | Transferable[],
      ) {
        const message = data as {
          revision?: number
          sequence?: number
          command?: { kind?: string }
        }
        const state = states.get(this)
        if (state && message.command) {
          if (active) messages++
          if (message.command.kind === "patch") {
            const nextRevision = message.revision ?? state.revision
            if (active) {
              supersededRenders += [...state.pending.values()].filter(
                (revision) =>
                  revision >= state.revision && revision < nextRevision,
              ).length
              revisionLagHighWater = Math.max(
                revisionLagHighWater,
                nextRevision - state.replied,
              )
            }
            state.revision = nextRevision
          }
          if (message.command.kind === "render") {
            state.pending.set(message.sequence ?? 0, message.revision ?? 0)
            if (active)
              pendingHighWater = Math.max(pendingHighWater, state.pending.size)
          }
        }
        if (state)
          state.revision = Math.max(state.revision, message.revision ?? 0)
        const start = performance.now()
        if (Array.isArray(options)) super.postMessage(data, options)
        else super.postMessage(data, options)
        if (active && message.command?.kind === "patch")
          sends.push(performance.now() - start)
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
