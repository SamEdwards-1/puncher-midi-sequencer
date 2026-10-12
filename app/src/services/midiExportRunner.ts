import {
  createEngine,
  type EngineFactory,
  exportMidi,
  exportStepMidi,
} from "@midiseq/core"
import type { MidiExportReply, MidiExportRequest } from "./midiExportProtocol"

export const runMidiExport = (
  request: MidiExportRequest,
  factory: EngineFactory = createEngine,
): MidiExportReply => {
  try {
    const bytes =
      request.step === undefined
        ? exportMidi(request.patch, request.options, factory)
        : exportStepMidi(request.patch, request.step, request.options, factory)
    return { kind: "done", buffer: bytes.buffer as ArrayBuffer }
  } catch (error) {
    return {
      kind: "error",
      message: error instanceof Error ? error.message : String(error),
    }
  }
}
