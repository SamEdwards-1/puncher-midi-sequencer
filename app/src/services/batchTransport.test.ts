import {
  createDefaultPatch,
  decodeBinaryMessage,
  encodeBinaryMessage,
  setVoice,
} from "@midiseq/core"
import { describe, expect, it } from "vitest"
import {
  BatchPatchReceiver,
  BatchPatchSender,
  BatchResultReader,
  BatchResultStream,
} from "./batchTransport"

describe("batch worker binary transport", () => {
  it("sends a full patch once and keeps later admitted jobs small", () => {
    const patch = createDefaultPatch()
    const sender = new BatchPatchSender()
    const receiver = new BatchPatchReceiver()
    const command = {
      kind: "preview",
      mode: "step",
      step: 0,
      accentAmount: 20,
      budget: 256,
    } as const
    const first = sender.encode(1, 1, patch, command)
    const cold = receiver.accept(first)
    const next = sender.encode(2, 2, patch, command)
    expect(next.byteLength).toBeLessThan(first.byteLength / 10)
    expect(receiver.accept(next).patch).toBe(cold.patch)
    const edited = setVoice(patch, 0, { velocity: 95 })
    expect(
      receiver.accept(sender.encode(3, 3, edited, command)).patch.voices[0]
        .velocity,
    ).toBe(95)
  })
  it("rejects a cold missing patch and rejects replay before changing resident state", () => {
    const sender = new BatchPatchSender()
    const patch = createDefaultPatch()
    const command = {
      kind: "preview",
      mode: "events",
      step: 0,
      budget: 256,
    } as const
    const first = sender.encode(1, 1, patch, command)
    const receiver = new BatchPatchReceiver()
    receiver.accept(first)
    expect(() => receiver.accept(first)).toThrow(/sequence/)
    const warm = sender.encode(2, 2, patch, command)
    expect(() => new BatchPatchReceiver().accept(warm)).toThrow(/patch/)
  })
  it("bounds each reply and only advances on matching continuation identity", () => {
    const identity = { sequence: 3, revision: 8, job: 13, engine: null, run: 0 }
    function* notes() {
      for (let i = 0; i < 700; i++)
        yield {
          kind: "previewNote",
          note: { voice: 0, note: 60, velocity: 64, dot: i, start: 0, end: 1 },
        } as const
    }
    const stream = new BatchResultStream(identity, notes(), [0, 0, 0, 0], 11)
    const reader = new BatchResultReader(identity, "preview")
    const first = stream.next(0).buffer
    expect(decodeBinaryMessage(first).records.length).toBeLessThanOrEqual(257)
    expect(reader.accept(first)).toBe(false)
    expect(() => stream.next(0)).toThrow(/continuation/)
    expect(() => reader.accept(first)).toThrow(/identity/)
    expect(reader.accept(stream.next(1).buffer)).toBe(false)
    expect(reader.accept(stream.next(2).buffer)).toBe(true)
    expect(reader.notes).toHaveLength(700)
    expect(reader.ms).toBe(11)
    expect(() => stream.next(3)).toThrow(/finished/)
  })
  it("rejects wrong job, revision, result kind and missing completion status", () => {
    const identity = { sequence: 1, revision: 2, job: 3, engine: null, run: 0 }
    const encode = (job: number, records: never[] = []) =>
      encodeBinaryMessage({ ...identity, job, kind: "results", records })
    const reader = new BatchResultReader(identity, "events")
    expect(() => reader.accept(encode(4))).toThrow(/identity/)
    expect(() => reader.accept(encode(3))).toThrow(/status/)
    const unexpected = encodeBinaryMessage({
      ...identity,
      kind: "results",
      records: [
        { kind: "created", engine: 0 },
        { kind: "previewStatus", done: true, voiceDots: [0, 0, 0, 0], ms: 0 },
      ],
    })
    expect(() => reader.accept(unexpected)).toThrow(/record/)
  })
})
