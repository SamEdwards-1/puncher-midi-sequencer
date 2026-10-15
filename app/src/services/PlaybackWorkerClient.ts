import {
  BINARY_LIMITS,
  type BinaryCommand,
  type BinaryIdentity,
  encodeBinaryMessage,
  type PatchJSON,
} from "@midiseq/core"
import type { PlaybackWorkerMetrics } from "./PlaybackWorker"
import { deltaCommands, diffPatch } from "./patchDelta"
import {
  type PlaybackBatch,
  type PlaybackCommand,
  type PlaybackEngineClient,
  type PlaybackReply,
  type PlaybackWindow,
} from "./playbackProtocol"
import {
  MAX_PLAYBACK_COMMANDS,
  MAX_PLAYBACK_PATCHES,
  playbackRecord,
} from "./playbackWire"

type Entry =
  | { command: PlaybackCommand }
  | {
      command: { kind: "render"; window: PlaybackWindow }
      received: (batch: PlaybackBatch) => void
    }
type Flight = {
  identity: BinaryIdentity
  entries: Entry[]
  patch: PatchJSON
  at: number
  bytes: number
  retried: boolean
}
export const createPlaybackWorkerClient = (
  patch: PatchJSON,
  seed: number,
  failed: (message: string) => void,
  metrics: PlaybackWorkerMetrics,
): PlaybackEngineClient => {
  let worker: Worker | null = null,
    disposed = false,
    ready = false,
    scheduled = false,
    sequence = 0,
    revision = 0,
    run = 0,
    ackedRevision = 0,
    residentPatch = patch
  let queue: Entry[] = [],
    flight: Flight | null = null,
    timeout: ReturnType<typeof setTimeout> | undefined,
    forceFull = false,
    retrying = false
  for (const key of [
    "messages",
    "encodedBytes",
    "encodeMs",
    "postMs",
    "maxPendingBytes",
    "maxQueued",
    "coalesced",
    "resyncs",
  ] as const)
    metrics[key] ??= 0
  const clearTimer = () => {
    clearTimeout(timeout)
    timeout = undefined
  }
  const fail = (message: string) => {
    if (disposed) return
    disposed = true
    clearTimer()
    queue = []
    flight = null
    worker?.terminate()
    metrics.failures++
    failed(message)
  }
  const schedule = () => {
    if (scheduled || disposed) return
    scheduled = true
    void Promise.resolve().then(() => {
      scheduled = false
      flush()
    })
  }
  const flush = () => {
    if (disposed || !ready || flight || !queue.length) return
    try {
      const planningAt = performance.now()
      const index = queue.findIndex((e) => e.command.kind === "render"),
        entries = queue.splice(0, index < 0 ? queue.length : index + 1)
      const changed = entries.some((e) =>
        [
          "patch",
          "init",
          "actions",
          "selectedVoice",
          "accent",
          "queue",
        ].includes(e.command.kind),
      )
      const newRevision = changed ? ++revision : revision
      let base = ackedRevision,
        nextPatch = residentPatch
      const records: BinaryCommand[] = []
      for (const entry of entries) {
        const command = entry.command
        if (command.kind === "render") {
          records.push({ kind: "window", ...command.window })
          continue
        }
        if (command.kind === "patch") {
          const delta = forceFull ? null : diffPatch(nextPatch, command.patch)
          if (delta === null)
            records.push({ kind: "patch", patch: command.patch })
          else records.push(...deltaCommands(delta, base, newRevision))
          nextPatch = command.patch
          base = newRevision
          forceFull = false
        } else {
          records.push(playbackRecord(command))
          if (command.kind === "init") nextPatch = command.patch
          if (
            [
              "init",
              "actions",
              "selectedVoice",
              "accent",
              "queue",
              "start",
              "stop",
            ].includes(command.kind)
          )
            base = newRevision
        }
      }
      const identity: BinaryIdentity = {
        sequence: ++sequence,
        revision: newRevision,
        run,
        job: null,
        engine: 0,
      }
      metrics.planMs = (metrics.planMs ?? 0) + performance.now() - planningAt
      let at = performance.now()
      const buffer = encodeBinaryMessage({
        kind: "commands",
        ...identity,
        records,
      })
      metrics.encodeMs = (metrics.encodeMs ?? 0) + performance.now() - at
      if (buffer.byteLength > BINARY_LIMITS.bytes)
        throw new Error("Playback packet exceeds byte limit")
      flight = {
        identity,
        entries,
        patch: nextPatch,
        at: performance.now(),
        bytes: buffer.byteLength,
        retried: retrying,
      }
      retrying = false
      metrics.encodedBytes = (metrics.encodedBytes ?? 0) + buffer.byteLength
      metrics.messages = (metrics.messages ?? 0) + 1
      metrics.maxPendingBytes = Math.max(
        metrics.maxPendingBytes ?? 0,
        buffer.byteLength,
      )
      timeout = setTimeout(() => fail("Playback worker timed out"), 5000)
      at = performance.now()
      worker?.postMessage(buffer, [buffer])
      metrics.postMs = (metrics.postMs ?? 0) + performance.now() - at
    } catch (error) {
      fail(String(error))
    }
  }
  const admit = (entry: Entry) => {
    if (disposed) return
    if (entry.command.kind === "patch") {
      const last = queue.at(-1)
      if (last?.command.kind === "patch") {
        last.command = entry.command
        metrics.coalesced = (metrics.coalesced ?? 0) + 1
        schedule()
        return
      }
      if (queue.length === 1 && queue[0].command.kind === "init") {
        queue[0].command = { ...queue[0].command, patch: entry.command.patch }
        metrics.coalesced = (metrics.coalesced ?? 0) + 1
        schedule()
        return
      }
      if (
        queue.filter(
          (e) => e.command.kind === "patch" || e.command.kind === "init",
        ).length >= MAX_PLAYBACK_PATCHES
      ) {
        fail("Playback patch queue overloaded")
        return
      }
    }
    if (queue.length >= MAX_PLAYBACK_COMMANDS) {
      fail("Playback command queue overloaded")
      return
    }
    queue.push(entry)
    metrics.maxQueued = Math.max(metrics.maxQueued ?? 0, queue.length)
    schedule()
  }
  const client: PlaybackEngineClient = {
    command(command) {
      admit({ command })
    },
    render(window, received) {
      if (
        disposed ||
        queue.some((e) => e.command.kind === "render") ||
        flight?.entries.some((e) => e.command.kind === "render")
      )
        return
      admit({ command: { kind: "render", window }, received })
    },
    cancel() {
      run++
      queue = queue.filter((e) => e.command.kind !== "render")
      if (flight)
        flight.entries = flight.entries.filter(
          (e) => e.command.kind !== "render",
        )
      return false
    },
    dispose() {
      if (disposed) return
      disposed = true
      clearTimer()
      queue = []
      flight = null
      worker?.terminate()
      worker = null
    },
  }
  try {
    worker = new Worker(new URL("./playback.worker.ts", import.meta.url), {
      type: "module",
    })
    worker.onmessage = ({ data }: MessageEvent<PlaybackReply>) => {
      if (disposed) return
      if (data.kind === "error") {
        fail(data.message)
        return
      }
      if (data.kind === "ready") {
        if (ready) {
          metrics.dropped++
          return
        }
        clearTimer()
        ready = true
        metrics.backend = data.backend
        metrics.initializationMs = data.ms
        schedule()
        return
      }
      const job = flight
      if (
        !job ||
        data.sequence !== job.identity.sequence ||
        data.run !== job.identity.run ||
        (data.kind !== "resync" && data.revision !== job.identity.revision)
      ) {
        metrics.dropped++
        return
      }
      clearTimer()
      flight = null
      if (data.kind === "resync") {
        if (job.retried) {
          fail("Playback state resynchronization failed")
          return
        }
        ackedRevision = data.revision
        revision = Math.max(revision, data.revision)
        forceFull = true
        retrying = true
        metrics.resyncs = (metrics.resyncs ?? 0) + 1
        const original = job.entries
        if (
          !original.some(
            (e) => e.command.kind === "patch" || e.command.kind === "init",
          )
        )
          original.unshift({ command: { kind: "patch", patch: residentPatch } })
        queue = [...original, ...queue]
        if (
          queue.length > MAX_PLAYBACK_COMMANDS ||
          queue.filter(
            (e) => e.command.kind === "patch" || e.command.kind === "init",
          ).length > MAX_PLAYBACK_PATCHES
        ) {
          fail("Playback recovery queue overloaded")
          return
        }
        schedule()
        return
      }
      ackedRevision = job.identity.revision
      residentPatch = job.patch
      if (data.kind === "batch") {
        const requested = job.entries.find((e) => "received" in e)
        if (job.identity.run === run && requested && "received" in requested) {
          const elapsed = performance.now() - job.at
          metrics.batches++
          metrics.workerMs += data.batch.ms
          metrics.roundTripMs += elapsed
          metrics.maxRoundTripMs = Math.max(metrics.maxRoundTripMs, elapsed)
          requested.received(data.batch)
        } else metrics.dropped++
      }
      schedule()
    }
    worker.onerror = () => fail("Playback worker failed")
    worker.onmessageerror = () => fail("Playback batch could not be read")
    timeout = setTimeout(() => fail("Playback worker timed out"), 5000)
    admit({ command: { kind: "init", patch, seed } })
  } catch (error) {
    fail(String(error))
  }
  return client
}
