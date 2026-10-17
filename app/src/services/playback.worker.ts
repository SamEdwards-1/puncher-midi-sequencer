import {
  BINARY_HEADER_BYTES,
  BINARY_LIMITS,
  createEngine,
  decodeBinaryMessage,
  loadWasmRuntime,
  peekBinaryHeader,
} from "@midiseq/core"
import type { PlaybackMessage, PlaybackReply } from "./playbackProtocol"
import { PlaybackResync, PlaybackRunner } from "./playbackRunner"

const start = performance.now()
// The opt-in WASM runtime falls back to the TypeScript engine when it fails
// to load (asset missing, CSP, offline cache): an `error` here would stop
// the player and panic every output, and the next Play would only repeat
// it (#373). Malformed protocol traffic still fails hard below.
const initializing = (
  import.meta.env.VITE_PLAYBACK_ENGINE === "wasm"
    ? loadWasmRuntime().then(
        (runtime) => ({
          backend: "wasm" as const,
          factory: runtime.createEngine,
        }),
        (error: unknown) => {
          console.warn(
            "WASM playback engine failed to load; using the TypeScript engine",
            error,
          )
          return { backend: "typescript" as const, factory: createEngine }
        },
      )
    : Promise.resolve({ backend: "typescript" as const, factory: createEngine })
).then(({ backend, factory }) => {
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
    data.byteLength < BINARY_HEADER_BYTES ||
    peekBinaryHeader(data).count > 512 ||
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
          const output = runner.batchBuffer(message.records, {
            sequence,
            revision: message.revision,
            run,
            job: null,
            engine: 0,
          })
          revision = message.revision
          self.postMessage(output, { transfer: [output] })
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
