import { createDefaultPatch, decodeBinaryMessage } from "@midiseq/core"
import { afterEach, describe, expect, it, vi } from "vitest"
import { BatchPatchSender } from "./batchTransport"
import type { MidiExportWireReply } from "./midiExportProtocol"

afterEach(() => {
  vi.unstubAllGlobals()
  vi.doUnmock("./batchEngine")
  vi.resetModules()
})

const options = {
  voices: [0, 1, 2, 3] as const,
  ccs: [],
  layout: "combined" as const,
  passes: 1,
  seed: 1,
}

describe("MIDI export worker", () => {
  it("busy_rejection_leaves_resident_patch_untouched", async () => {
    // Engine loading is held open so the first export keeps the worker busy.
    let ready: () => void = () => {}
    const held = new Promise<void>((resolve) => {
      ready = resolve
    })
    vi.doMock("./batchEngine", async (original) => {
      const actual = await original<typeof import("./batchEngine")>()
      return {
        ...actual,
        loadBatchEngine: () => held.then(() => actual.loadBatchEngine()),
      }
    })
    const worker = {
      postMessage: vi.fn(),
      onmessage: undefined as unknown as (event: {
        data: unknown
      }) => Promise<void>,
    }
    vi.stubGlobal("self", worker)
    await import("./midiExport.worker")
    const reply = (index: number) =>
      decodeBinaryMessage(
        (worker.postMessage.mock.calls[index][0] as MidiExportWireReply).packet,
      )
    const sender = new BatchPatchSender()
    const base = createDefaultPatch()
    const edited = { ...base, transposeAmt: 5 }
    const later = { ...base, transposeAmt: 9 }
    const operation = { kind: "export" as const, options, budget: 256 }

    const first = worker.onmessage({
      data: sender.encode(1, 1, base, { ...operation, patch: base }),
    })
    // Prepared but never committed: the client learns it was rejected and
    // builds its next delta on revision 1, as MidiExporter does after a restart.
    const rejected = sender.prepare(2, 2, edited, {
      ...operation,
      patch: edited,
    })
    await worker.onmessage({ data: rejected.buffer })
    expect(reply(0)).toMatchObject({ kind: "error", job: 2 })
    ready()
    await first
    expect(reply(1)).toMatchObject({ kind: "results", job: 1 })

    await worker.onmessage({
      data: sender.encode(3, 3, later, { ...operation, patch: later }),
    })
    expect(reply(2)).toMatchObject({ kind: "results", job: 3 })
    expect(worker.postMessage.mock.calls[2][0].buffer).toBeInstanceOf(
      ArrayBuffer,
    )
  })
})
