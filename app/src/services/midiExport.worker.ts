import { encodeBinaryMessage } from "@midiseq/core"
import { loadBatchEngine } from "./batchEngine"
import { BatchPatchReceiver } from "./batchTransport"
import type { MidiExportWireReply } from "./midiExportProtocol"
import { runMidiExport } from "./midiExportRunner"

const patches = new BatchPatchReceiver()
let busy = false
self.onmessage = async ({ data }: MessageEvent<ArrayBuffer>) => {
  // A malformed packet fails the worker; a validated engine/export failure is a reply.
  const { patch, operation, identity } = patches.accept(data)
  try {
    if (busy || operation.kind !== "export")
      throw new Error("Invalid or busy MIDI export")
    busy = true
    const { factory } = await loadBatchEngine()
    const result = runMidiExport(
      { patch, options: operation.options, step: operation.step },
      factory,
    )
    if (result.kind === "error") throw new Error(result.message)
    const packet = encodeBinaryMessage({
      ...identity,
      kind: "results",
      records: [
        { kind: "previewStatus", done: true, voiceDots: [0, 0, 0, 0], ms: 0 },
      ],
    })
    const reply: MidiExportWireReply = { packet, buffer: result.buffer }
    self.postMessage(reply, { transfer: [packet, result.buffer] })
  } catch (error) {
    const packet = encodeBinaryMessage({
      ...identity,
      kind: "error",
      records: [
        {
          kind: "error",
          code: "internal",
          message: error instanceof Error ? error.message : String(error),
          record: null,
        },
      ],
    })
    self.postMessage({ packet } satisfies MidiExportWireReply, {
      transfer: [packet],
    })
  } finally {
    busy = false
  }
}
self.onmessageerror = () => {
  throw new Error("MIDI export batch could not be read")
}
