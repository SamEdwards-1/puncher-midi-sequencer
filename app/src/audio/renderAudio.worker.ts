import { loadBatchEngine } from "../services/batchEngine"
import { BatchPatchReceiver } from "../services/batchTransport"
import type { AudioBatchMessage, AudioBatchReply } from "./audioBatchProtocol"
import { WavTooLong } from "./encodeWav"
import { renderAudio } from "./renderAudio"

const UNWRITTEN = 4
const patches = new BatchPatchReceiver()
let job: number | null = null
let unwritten = 0
let caughtUp: () => void = () => {}
const reply = (message: AudioBatchReply, transfer: Transferable[] = []) =>
  self.postMessage(message, { transfer })
const waitForWrites = async (limit: number) => {
  while (unwritten >= limit)
    await new Promise<void>((resolve) => {
      caughtUp = resolve
    })
}
const send = async (bytes: Uint8Array<ArrayBuffer>) => {
  const own =
    bytes.byteLength === bytes.buffer.byteLength ? bytes : bytes.slice()
  if (job === null) throw new Error("Audio job missing")
  reply({ job, type: "piece", bytes: own }, [own.buffer])
  unwritten++
  await waitForWrites(UNWRITTEN)
}
const receive = async (data: AudioBatchMessage) => {
  if (data.type === "written") {
    if (data.job !== job) return
    if (unwritten <= 0) throw new Error("Unexpected audio write credit")
    unwritten--
    caughtUp()
    return
  }
  if (job !== null) throw new Error("Audio render worker busy")
  const decoded = patches.accept(data.packet)
  if (decoded.identity.job !== data.job || decoded.operation.kind !== "export")
    throw new Error("Invalid audio batch identity")
  job = data.job
  unwritten = 0
  try {
    const { factory } = await loadBatchEngine()
    await renderAudio(
      { ...data.request, patch: decoded.patch },
      send,
      (progress) => reply({ job: data.job, type: "progress", progress }),
      undefined,
      factory,
    )
    await waitForWrites(1)
    reply({ job: data.job, type: "done" })
  } catch (error) {
    reply({
      job: data.job,
      type: "error",
      message: error instanceof Error ? error.message : String(error),
      ...(error instanceof WavTooLong ? { wavTooLong: true as const } : {}),
    })
  } finally {
    job = null
  }
}
self.onmessage = ({ data }: MessageEvent<AudioBatchMessage>) =>
  receive(data).catch((error) => {
    // Event dispatch does not forward rejected async handlers to Worker.onerror.
    setTimeout(() => {
      throw error
    }, 0)
  })
self.onmessageerror = () => {
  throw new Error("Audio export batch could not be read")
}
