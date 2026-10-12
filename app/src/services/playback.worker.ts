import { createEngine, loadWasmRuntime } from "@midiseq/core"
import {
  PLAYBACK_PROTOCOL,
  type PlaybackMessage,
  type PlaybackReply,
} from "./playbackProtocol"
import { PlaybackRunner } from "./playbackRunner"

const start = performance.now()
const backend =
  import.meta.env.VITE_PLAYBACK_ENGINE === "wasm" ? "wasm" : "typescript"
const initializing = (
  backend === "wasm"
    ? loadWasmRuntime().then((runtime) => runtime.createEngine)
    : Promise.resolve(createEngine)
).then((factory) => {
  self.postMessage({
    kind: "ready",
    backend,
    ms: performance.now() - start,
  } satisfies PlaybackReply)
  return new PlaybackRunner(factory)
})
// Install the handler before initialization completes. A single chain prevents
// async WASM startup from reordering rapid edits and transport commands.
let queue = Promise.resolve()
let sequence = 0
let failed = false
const fail = (error: unknown) => {
  if (failed) return
  failed = true
  self.postMessage({
    kind: "error",
    message: error instanceof Error ? error.message : String(error),
  } satisfies PlaybackReply)
}
void initializing.catch(fail)
self.onmessage = ({ data }: MessageEvent<PlaybackMessage>) => {
  queue = queue
    .then(async () => {
      if (failed) return
      if (data.version !== PLAYBACK_PROTOCOL || data.sequence !== sequence + 1)
        throw new Error("Out-of-order playback command")
      sequence = data.sequence
      const runner = await initializing
      if (data.command.kind === "render") {
        self.postMessage({
          kind: "batch",
          sequence,
          revision: data.revision,
          run: data.run,
          batch: runner.window(data.command.window),
        } satisfies PlaybackReply)
      } else runner.command(data.command)
    })
    .catch(fail)
}
self.onmessageerror = () =>
  fail(new Error("Playback command could not be read"))
