import {
  BatchWorkerEndpoint,
  installBatchWorker,
  postToPage,
} from "./BatchWorkerEndpoint"
import { loadBatchEngine } from "./batchEngine"
import { wrapMidiExportReply } from "./midiExportProtocol"
import { runMidiExport } from "./midiExportRunner"

installBatchWorker(
  new BatchWorkerEndpoint(
    async ({ patch, operation }) => {
      if (operation.kind !== "export") throw new Error("Invalid MIDI export")
      const { factory } = await loadBatchEngine()
      const result = runMidiExport(
        { patch, options: operation.options, step: operation.step },
        factory,
      )
      if (result.kind === "error") throw new Error(result.message)
      return {
        records: [][Symbol.iterator](),
        attachment: { extra: result.buffer, transfer: [result.buffer] },
      }
    },
    postToPage,
    { wrap: wrapMidiExportReply },
  ),
)
