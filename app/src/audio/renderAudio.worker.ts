import {
  BatchWorkerEndpoint,
  installBatchWorker,
  postToPage,
} from "../services/BatchWorkerEndpoint"
import { loadBatchEngine } from "../services/batchEngine"
import {
  type AudioBatchMessage,
  type AudioBatchReply,
  wrapAudioReply,
} from "./audioBatchProtocol"
import { WavTooLong } from "./encodeWav"
import { renderAudio } from "./renderAudio"

// Pieces in flight before the page's write credit is awaited.
const UNWRITTEN = 4
// The render message whose packet the endpoint is about to accept; a credit
// counts against it only while its job is the one rendering.
let render: Extract<AudioBatchMessage, { type: "render" }> | null = null
let rendering: number | null = null
let unwritten = 0
let caughtUp: () => void = () => {}
let wavTooLong = false
const waitForWrites = async (limit: number) => {
  while (unwritten >= limit)
    await new Promise<void>((resolve) => {
      caughtUp = resolve
    })
}

installBatchWorker(
  new BatchWorkerEndpoint(
    async ({ patch, identity, operation }, reply) => {
      const request = render
      render = null
      if (
        !request ||
        identity.job !== request.job ||
        operation.kind !== "export"
      )
        throw new Error("Invalid audio batch identity")
      const job = request.job
      const tell = (message: AudioBatchReply, transfer: Transferable[] = []) =>
        reply(message, transfer)
      rendering = job
      unwritten = 0
      wavTooLong = false
      try {
        const { factory } = await loadBatchEngine()
        await renderAudio(
          { ...request.request, patch },
          async (bytes) => {
            const own =
              bytes.byteLength === bytes.buffer.byteLength
                ? bytes
                : bytes.slice()
            tell({ job, type: "piece", bytes: own }, [own.buffer])
            unwritten++
            await waitForWrites(UNWRITTEN)
          },
          (progress) => tell({ job, type: "progress", progress }),
          undefined,
          factory,
        )
        await waitForWrites(1)
        return { records: [][Symbol.iterator]() }
      } catch (error) {
        wavTooLong = error instanceof WavTooLong
        throw error
      } finally {
        rendering = null
      }
    },
    postToPage,
    {
      // Read-and-clear: the flag belongs only to the error reply that raised
      // it, not to a later reject the endpoint sends before the next render.
      wrap: wrapAudioReply(() => {
        const was = wavTooLong
        wavTooLong = false
        return was
      }),
      unwrap: (message) => {
        const data = message as AudioBatchMessage
        if (data.type === "written") {
          if (data.job !== rendering) return null
          if (unwritten <= 0) throw new Error("Unexpected audio write credit")
          unwritten--
          caughtUp()
          return null
        }
        render = data
        return data.packet
      },
    },
  ),
)
