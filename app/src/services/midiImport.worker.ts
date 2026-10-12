import type { MidiImportRequest } from "./midiImportProtocol"
import { createMidiImportRunner } from "./midiImportRunner"

const run = createMidiImportRunner()
self.onmessage = ({ data }: MessageEvent<MidiImportRequest>) => {
  const { reply, transfer } = run(data)
  self.postMessage(reply, { transfer })
}
