import { loadBatchEngine } from "./batchEngine"
import type { MidiExportRequest } from "./midiExportProtocol"
import { runMidiExport } from "./midiExportRunner"

self.onmessage = async ({ data }: MessageEvent<MidiExportRequest>) => {
  try {
    const { factory } = await loadBatchEngine()
    const reply = runMidiExport(data, factory)
    self.postMessage(reply, {
      transfer: reply.kind === "done" ? [reply.buffer] : [],
    })
  } catch (error) {
    self.postMessage({
      kind: "error",
      message: error instanceof Error ? error.message : String(error),
    })
  }
}
