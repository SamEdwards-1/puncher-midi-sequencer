import type { MidiExportOptions, PatchJSON, StepIndex } from "@midiseq/core"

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
