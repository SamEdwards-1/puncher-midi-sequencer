import type { PatchJSON } from "@midiseq/core"
import type {
  PlaybackBatch,
  PlaybackCommand,
  PlaybackEngineClient,
  PlaybackWindow,
} from "./playbackProtocol"
import { PLAYBACK_WATCHDOG_MS } from "./playbackWire"

/** Calls held while the client downloads; far above any edit burst a user
 * makes in the watchdog window, so the client's own limits decide overload. */
export const MAX_PLAYBACK_BOOTSTRAP_CALLS = 1024

/** The stable health fields every player keeps. `profile` is the bench's
 * opt-in (app/src/performance/playbackWorker.ts): the client and the player
 * write it only when it is present, so the hot paths read no clock
 * otherwise (#381). */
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
  profile?: PlaybackProfile
}

/** Per-phase counters and timings read only by app/src/performance/*. */
export interface PlaybackProfile {
  messages: number
  encodedBytes: number
  planMs: number
  encodeMs: number
  postMs: number
  maxPendingBytes: number
  maxQueued: number
  coalesced: number
  resyncs: number
  replyMessages: number
  replyBytes: number
  maxReplyBytes: number
  replyEvents: number
  roundSnapshots: number
  fullSnapshots: number
  deltaSnapshots: number
  snapshotFullBytes: number
  snapshotWireBytes: number
  decodeMs: number
  decodeWaitMs: number
  maxDecodeChunkMs: number
  decodeYields: number
  dispatchMs: number
  maxDispatchMs: number
}

export const createPlaybackProfile = (): PlaybackProfile => ({
  messages: 0,
  encodedBytes: 0,
  planMs: 0,
  encodeMs: 0,
  postMs: 0,
  maxPendingBytes: 0,
  maxQueued: 0,
  coalesced: 0,
  resyncs: 0,
  replyMessages: 0,
  replyBytes: 0,
  maxReplyBytes: 0,
  replyEvents: 0,
  roundSnapshots: 0,
  fullSnapshots: 0,
  deltaSnapshots: 0,
  snapshotFullBytes: 0,
  snapshotWireBytes: 0,
  decodeMs: 0,
  decodeWaitMs: 0,
  maxDecodeChunkMs: 0,
  decodeYields: 0,
  dispatchMs: 0,
  maxDispatchMs: 0,
})

/** Defer the wire and worker download until Play. Calls made before the
 * client loads are replayed to it in order; it admits them as if live.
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
  // Admission (patch coalescing, MAX_PLAYBACK_*, one render) is the client's;
  // this only holds calls until it loads. The cap is the one guard against a
  // page that keeps editing while the download stalls. (#391)
  const invoke = (call: (typeof calls)[number]) => {
    if (disposed) return
    if (client !== null) {
      dispatch(call, client)
      return
    }
    if (calls.length >= MAX_PLAYBACK_BOOTSTRAP_CALLS) {
      fail("Playback startup queue overloaded")
      return
    }
    calls.push(call)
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
