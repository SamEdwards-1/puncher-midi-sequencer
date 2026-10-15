import {
  BINARY_LIMITS,
  createEngine,
  decodeBinaryMessage,
  loadWasmRuntime,
} from "@midiseq/core"
import type { PlaybackMessage, PlaybackReply } from "./playbackProtocol"
import { PlaybackResync, PlaybackRunner } from "./playbackRunner"

const start = performance.now(),
  backend =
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
let queue = Promise.resolve(),
  sequence = 0,
  run = 0,
  revision = 0,
  failed = false,
  queuedBytes = 0,
  queuedPackets = 0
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
  if (failed) return
  if (
    !(data instanceof ArrayBuffer) ||
    data.byteLength > BINARY_LIMITS.bytes ||
    data.byteLength < 64 ||
    new DataView(data).getUint32(12, true) > 512 ||
    queuedPackets >= 2 ||
    queuedBytes + data.byteLength > BINARY_LIMITS.queuedBytes
  ) {
    fail(new Error("Playback ingress limit or invalid buffer"))
    return
  }
  queuedBytes += data.byteLength
  queuedPackets++
  queue = queue
    .then(async () => {
      try {
        if (failed) return
        const message = decodeBinaryMessage(data)
        if (
          message.kind !== "commands" ||
          message.engine !== 0 ||
          message.job !== null ||
          message.sequence !== sequence + 1 ||
          message.run < run
        )
          throw new Error("Out-of-order playback command")
        sequence = message.sequence
        run = message.run
        const runner = await initializing
        try {
          if (message.revision < revision) throw new PlaybackResync(revision)
          const batch = runner.batch(message.records, message.revision)
          revision = message.revision
          if (batch)
            self.postMessage({
              kind: "batch",
              sequence,
              revision,
              run,
              batch,
            } satisfies PlaybackReply)
          else
            self.postMessage({
              kind: "ack",
              sequence,
              revision,
              run,
            } satisfies PlaybackReply)
        } catch (error) {
          if (error instanceof PlaybackResync)
            self.postMessage({
              kind: "resync",
              sequence,
              revision: error.revision,
              run,
            } satisfies PlaybackReply)
          else throw error
        }
      } finally {
        queuedBytes -= data.byteLength
        queuedPackets--
      }
    })
    .catch(fail)
}
self.onmessageerror = () =>
  fail(new Error("Playback command could not be read"))
