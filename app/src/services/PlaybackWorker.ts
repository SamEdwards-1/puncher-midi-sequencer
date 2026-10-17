import type { PatchJSON } from "@midiseq/core"
import type {
  PlaybackBatch,
  PlaybackCommand,
  PlaybackEngineClient,
  PlaybackWindow,
} from "./playbackProtocol"
import {
  MAX_PLAYBACK_COMMANDS,
  MAX_PLAYBACK_PATCHES,
  PLAYBACK_WATCHDOG_MS,
} from "./playbackWire"

export interface PlaybackWorkerMetrics {
  backend: "typescript" | "wasm" | "initializing"
  // True when a build that opted into the WASM engine fell back to the
  // TypeScript one because the runtime failed to load (#373).
  wasmFallback?: boolean
  initializationMs: number
  batches: number
  workerMs: number
  roundTripMs: number
  maxRoundTripMs: number
  dropped: number
  failures: number
  messages?: number
  encodedBytes?: number
  planMs?: number
  encodeMs?: number
  postMs?: number
  maxPendingBytes?: number
  maxQueued?: number
  coalesced?: number
  resyncs?: number
  replyMessages?: number
  replyBytes?: number
  maxReplyBytes?: number
  replyEvents?: number
  roundSnapshots?: number
  fullSnapshots?: number
  deltaSnapshots?: number
  snapshotFullBytes?: number
  snapshotWireBytes?: number
  decodeMs?: number
  decodeWaitMs?: number
  maxDecodeChunkMs?: number
  decodeYields?: number
  dispatchMs?: number
  maxDispatchMs?: number
}

/** Defer the wire and worker download until Play. The player keeps only its
 * latest configuration before Play; active commands retain their order.
 */
export const createPlaybackWorker = (
  patch: PatchJSON,
  seed: number,
  failed: (message: string) => void,
  metrics: PlaybackWorkerMetrics,
): PlaybackEngineClient => {
  let client: PlaybackEngineClient | null = null
  let disposed = false
  let calls: (
    | { kind: "command"; command: PlaybackCommand }
    | {
        kind: "render"
        window: PlaybackWindow
        received: (batch: PlaybackBatch) => void
      }
  )[] = []
  const dispatch = (
    call: (typeof calls)[number],
    target: PlaybackEngineClient,
  ) => {
    if (call.kind === "command") target.command(call.command)
    else target.render(call.window, call.received)
  }
  const invoke = (call: (typeof calls)[number]) => {
    if (disposed) return
    if (client !== null) {
      dispatch(call, client)
      return
    }
    if (call.kind === "command" && call.command.kind === "patch") {
      const last = calls.at(-1)
      if (last?.kind === "command" && last.command.kind === "patch") {
        last.command = call.command
        metrics.coalesced = (metrics.coalesced ?? 0) + 1
        return
      }
      if (
        calls.filter((c) => c.kind === "command" && c.command.kind === "patch")
          .length >= MAX_PLAYBACK_PATCHES
      ) {
        fail("Playback startup patch queue overloaded")
        return
      }
    }
    if (call.kind === "render" && calls.some((c) => c.kind === "render")) return
    if (calls.length >= MAX_PLAYBACK_COMMANDS) {
      fail("Playback startup command queue overloaded")
      return
    }
    calls.push(call)
    metrics.maxQueued = Math.max(metrics.maxQueued ?? 0, calls.length)
  }
  const fail = (error: unknown) => {
    if (disposed) return
    disposed = true
    clearTimeout(timeout)
    calls = []
    metrics.failures++
    failed(String(error))
  }
  const timeout = setTimeout(
    () => fail("Playback client timed out"),
    PLAYBACK_WATCHDOG_MS,
  )
  void import("./PlaybackWorkerClient").then(
    ({ createPlaybackWorkerClient }) => {
      clearTimeout(timeout)
      if (disposed) return
      client = createPlaybackWorkerClient(patch, seed, failed, metrics)
      for (const call of calls) dispatch(call, client)
      calls = []
    },
    (error) => {
      clearTimeout(timeout)
      fail(error)
    },
  )
  return {
    command: (command) => invoke({ kind: "command", command }),
    render: (window, received) => invoke({ kind: "render", window, received }),
    cancel() {
      if (client !== null) {
        client.cancel()
        return false
      }
      disposed = true
      clearTimeout(timeout)
      calls = []
      return true
    },
    dispose() {
      disposed = true
      clearTimeout(timeout)
      calls = []
      client?.dispose()
    },
  }
}
