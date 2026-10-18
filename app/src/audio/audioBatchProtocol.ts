// The audio-render worker wire. The page posts `render` (an MSQB command
// packet plus codec settings, keyed by job); the worker streams `piece`
// replies and the page answers each written piece with a `written` credit.
// Credit protocol: the worker keeps at most AUDIO_UNWRITTEN_PIECES pieces in
// flight and awaits credits past that (renderAudio.worker.ts); the page
// fails the job if more than that many arrive unwritten (AudioRenderer.ts).
// Done/error come back as replies keyed by job, never as a packet.
import { decodeBinaryMessage } from "@midiseq/core"
import type { BatchSideChannel } from "../services/BatchWorkerEndpoint"
import type { AudioRenderRequest, AudioWorkerReply } from "./audioExport"

/** Pieces the worker may have in flight before it awaits a `written` credit. */
export const AUDIO_UNWRITTEN_PIECES = 4
// Only small render/codec settings accompany the transferable binary sequencing packet.
export type AudioBatchMessage =
  | {
      type: "render"
      job: number
      packet: ArrayBuffer
      request: Omit<AudioRenderRequest, "patch">
    }
  | { type: "written"; job: number }
export type AudioBatchReply = AudioWorkerReply & { job: number }

/**
 * The audio wire never carries a binary packet back to the page: the
 * endpoint's done/error packets become `done`/`error` replies keyed by the
 * packet's job, and pieces and progress go out as side replies. `wavTooLong`
 * is the one error detail a packet cannot carry; the worker records it before
 * the error reaches the endpoint.
 */
export const wrapAudioReply = (
  wavTooLong: () => boolean,
): NonNullable<BatchSideChannel["wrap"]> => {
  return (packet) => {
    const reply = decodeBinaryMessage(packet)
    const job = reply.job ?? -1
    const message: AudioBatchReply =
      reply.kind === "error"
        ? {
            job,
            type: "error",
            message: reply.records[0].message,
            ...(wavTooLong() ? { wavTooLong: true as const } : {}),
          }
        : { job, type: "done" }
    return { message, transfer: [] }
  }
}
