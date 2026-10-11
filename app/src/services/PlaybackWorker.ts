import type { PatchJSON } from "@midiseq/core"
import type { PlaybackEngineClient } from "./playbackProtocol"

export interface PlaybackWorkerMetrics {
  backend: "typescript" | "wasm" | "initializing"
  initializationMs: number
  batches: number
  workerMs: number
  roundTripMs: number
  maxRoundTripMs: number
  dropped: number
  failures: number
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
  let calls: ((client: PlaybackEngineClient) => void)[] = []
  const invoke = (call: (client: PlaybackEngineClient) => void) => {
    if (disposed) return
    if (client === null) calls.push(call)
    else call(client)
  }
  const fail = (error: unknown) => {
    if (disposed) return
    disposed = true
    calls = []
    metrics.failures++
    failed(String(error))
  }
  const timeout = setTimeout(() => fail("Playback client timed out"), 5000)
  void import("./PlaybackWorkerClient").then(
    ({ createPlaybackWorkerClient }) => {
      clearTimeout(timeout)
      if (disposed) return
      client = createPlaybackWorkerClient(patch, seed, failed, metrics)
      for (const call of calls) call(client)
      calls = []
    },
    (error) => {
      clearTimeout(timeout)
      fail(error)
    },
  )
  return {
    command: (command) => invoke((client) => client.command(command)),
    render: (window, received) =>
      invoke((client) => client.render(window, received)),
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
