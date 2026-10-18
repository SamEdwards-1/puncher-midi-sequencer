// The MIDI-export worker wire. The page posts an MSQB command packet (the
// export command) and the worker replies with `MidiExportWireReply`: the
// endpoint's result/error packet plus, on success, the finished .mid file
// as a separate ArrayBuffer. Both buffers are transferables: the worker
// gives them up and the page owns them. A done packet must carry exactly
// one finished previewStatus record, and the file at least
// MIN_MIDI_FILE_BYTES (a header chunk and one empty track chunk).
import type { MidiExportOptions, PatchJSON, StepIndex } from "@midiseq/core"
import type { BatchSideChannel } from "./BatchWorkerEndpoint"

/** `MThd` (8 + 6 bytes) is the smallest Standard MIDI File prefix. */
export const MIN_MIDI_FILE_BYTES = 14

/** Data only: the rendering boundary can later be implemented by another engine. */
export interface MidiExportRequest {
  patch: PatchJSON
  options: MidiExportOptions
  step?: StepIndex
}

export type MidiExportReply =
  | { kind: "done"; buffer: ArrayBuffer }
  | { kind: "error"; message: string }

/** Small identity packet plus the original independently transferable MIDI file. */
export interface MidiExportWireReply {
  packet: ArrayBuffer
  buffer?: ArrayBuffer
}

/** The worker's wire: the file buffer is the endpoint attachment on the done packet. */
export const wrapMidiExportReply: NonNullable<BatchSideChannel["wrap"]> = (
  packet,
  attachment,
) => {
  const reply: MidiExportWireReply =
    attachment?.extra instanceof ArrayBuffer
      ? { packet, buffer: attachment.extra }
      : { packet }
  return { message: reply, transfer: [packet, ...(attachment?.transfer ?? [])] }
}
