import type { PatchJSON } from "@midiseq/core"
import type { PlaybackWorkerMetrics } from "./PlaybackWorker"
import {
  PLAYBACK_PROTOCOL,
  type PlaybackBatch,
  type PlaybackCommand,
  type PlaybackEngineClient,
  type PlaybackMessage,
  type PlaybackReply,
  type PlaybackWindow,
} from "./playbackProtocol"
export const createPlaybackWorkerClient = (
  patch: PatchJSON,
  seed: number,
  failed: (message: string) => void,
  metrics: PlaybackWorkerMetrics,
): PlaybackEngineClient => {
  let worker: Worker | null = null
  let sequence = 0
  let revision = 0
  let run = 0
  let disposed = false
  let pending: {
    sequence: number
    run: number
    revision: number
    at: number
    received: (batch: PlaybackBatch) => void
  } | null = null
  let timeout: ReturnType<typeof setTimeout> | undefined
  const clear = () => {
    clearTimeout(timeout)
    pending = null
  }
  const fail = (message: string) => {
    if (disposed) return
    disposed = true
    clear()
    worker?.terminate()
    metrics.failures++
    failed(message)
  }
  const post = (command: PlaybackMessage["command"]) => {
    if (disposed) return
    try {
      worker?.postMessage({
        version: PLAYBACK_PROTOCOL,
        sequence: ++sequence,
        revision,
        run,
        command,
      } satisfies PlaybackMessage)
    } catch (error) {
      fail(String(error))
    }
  }
  const client: PlaybackEngineClient = {
    command(command: PlaybackCommand) {
      if (
        ["patch", "actions", "selectedVoice", "accent", "queue"].includes(
          command.kind,
        )
      )
        revision++
      post(command)
    },
    render(window: PlaybackWindow, received) {
      if (disposed || pending !== null) return
      pending = {
        sequence: sequence + 1,
        run,
        revision,
        at: performance.now(),
        received,
      }
      timeout = setTimeout(() => fail("Playback worker timed out"), 5000)
      post({ kind: "render", window })
    },
    cancel() {
      run++
      clear()
      return false
    },
    dispose() {
      disposed = true
      clear()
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
        metrics.backend = data.backend
        metrics.initializationMs = data.ms
        return
      }
      const job = pending
      if (
        job === null ||
        data.sequence !== job.sequence ||
        data.run !== job.run ||
        data.revision !== job.revision
      ) {
        metrics.dropped++
        return
      }
      const elapsed = performance.now() - job.at
      clear()
      metrics.batches++
      metrics.workerMs += data.batch.ms
      metrics.roundTripMs += elapsed
      metrics.maxRoundTripMs = Math.max(metrics.maxRoundTripMs, elapsed)
      job.received(data.batch)
    }
    worker.onerror = () => fail("Playback worker failed")
    worker.onmessageerror = () => fail("Playback batch could not be read")
    client.command({ kind: "init", patch, seed })
  } catch (error) {
    // Construction is deferred by the player until Play, so failure can safely
    // stop the transport. There is deliberately no UI-thread engine fallback.
    fail(String(error))
  }
  return client
}
