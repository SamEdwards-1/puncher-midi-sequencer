import type { MidiExportOptions, PatchJSON, StepIndex } from "@midiseq/core"
import type { BatchSideChannel } from "./BatchWorkerEndpoint"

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
