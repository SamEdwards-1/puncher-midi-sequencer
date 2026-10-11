import { exportMidi, exportStepMidi } from "@midiseq/core"
import type { MidiExportReply, MidiExportRequest } from "./midiExportProtocol"

export const runMidiExport = (request: MidiExportRequest): MidiExportReply => {
  try {
    const bytes =
      request.step === undefined
        ? exportMidi(request.patch, request.options)
        : exportStepMidi(request.patch, request.step, request.options)
    return { kind: "done", buffer: bytes.buffer as ArrayBuffer }
  } catch (error) {
    return {
      kind: "error",
      message: error instanceof Error ? error.message : String(error),
    }
  }
}
