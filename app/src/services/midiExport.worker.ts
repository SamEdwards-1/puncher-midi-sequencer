import type { MidiExportRequest } from "./midiExportProtocol"
import { runMidiExport } from "./midiExportRunner"

self.onmessage = ({ data }: MessageEvent<MidiExportRequest>) => {
  const reply = runMidiExport(data)
  self.postMessage(reply, {
    transfer: reply.kind === "done" ? [reply.buffer] : [],
  })
}
