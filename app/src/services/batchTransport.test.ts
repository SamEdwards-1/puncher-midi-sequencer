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

it("sends only a changed dense envelope and rejects stale bases before changing resident references", () => {
  const sender = new BatchPatchSender()
  const receiver = new BatchPatchReceiver()
  const patch = createDefaultPatch()
  patch.size = 64
  patch.steps.forEach((step, index) => {
    step.envelopes = [
      {
        id: index,
        cc: 74,
        channel: 1,
        points: Array.from({ length: 256 }, (_, point) => ({
          time: point / 255,
          value: point % 128,
        })),
      },
    ]
  })
  const operation = {
    kind: "preview",
    mode: "events",
    step: 0,
    budget: 256,
  } as const
  const first = receiver.accept(sender.encode(1, 7, patch, operation))
  const steps = patch.steps.map((step, index) =>
    index === 7
      ? {
          ...step,
          envelopes: step.envelopes.map((e) => ({
            ...e,
            points: e.points.map((point, i) =>
              i === 3 ? { ...point, value: 99 } : point,
            ),
          })),
        }
      : step,
  )
  const edited = { ...patch, steps }
  const next = sender.encode(2, 8, edited, operation)
  expect(next.byteLength).toBeLessThan(5000)
  const message = decodeBinaryMessage(next)
  expect(message.records[0].kind).toBe("envelopePoints")
  if (
    message.kind !== "commands" ||
    message.records[0].kind !== "envelopePoints"
  )
    throw new Error("Expected envelope delta")
  const stale = encodeBinaryMessage({
    ...message,
    records: [
      { ...message.records[0], baseRevision: 6 },
      ...message.records.slice(1),
    ],
  })
  expect(() => receiver.accept(stale)).toThrow(/revision/)
  const second = receiver.accept(next)
  expect(second.patch.steps[7].envelopes[0].points[3].value).toBe(99)
  expect(second.patch.voices).toBe(first.patch.voices)
  expect(second.patch.steps[0]).toBe(first.patch.steps[0])
})

it("installs exports once, preserves warm patch identity and requires a cold patch after worker restart", () => {
  const sender = new BatchPatchSender()
  const receiver = new BatchPatchReceiver()
  const patch = createDefaultPatch()
  const operation = {
    kind: "export",
    options: {
      voices: [0] as const,
      ccs: [],
      layout: "combined" as const,
      passes: 1,
    },
    budget: 256,
  } as const
  const first = sender.encode(1, 1, patch, operation)
  const cold = receiver.accept(first)
  const warm = sender.encode(2, 2, patch, operation)
  expect(warm.byteLength).toBeLessThan(first.byteLength / 10)
  expect(receiver.accept(warm).patch).toBe(cold.patch)
  expect(() => new BatchPatchReceiver().accept(warm)).toThrow(/patch/)
  const restarted = new BatchPatchSender().encode(3, 3, patch, operation)
  expect(new BatchPatchReceiver().accept(restarted).patch).toEqual(patch)
})

it("does not let a cancelled prepared packet commit over a newer dispatched patch", () => {
  const sender = new BatchPatchSender()
  const patch = createDefaultPatch()
  const next = setVoice(patch, 0, { velocity: 101 })
  const operation = {
    kind: "preview",
    mode: "step",
    step: 0,
    budget: 256,
  } as const
  const abandoned = sender.prepare(1, 1, patch, operation)
  sender.encode(2, 2, next, operation)
  abandoned.commit()
  const warm = decodeBinaryMessage(sender.encode(3, 3, next, operation))
  expect(warm.records).toHaveLength(1)
})

it("does not expose partial preview metadata when a late result record has the wrong domain", () => {
  const identity = { sequence: 1, revision: 1, job: 1, engine: null, run: 0 }
  const reader = new BatchResultReader(identity, "preview")
  const packet = encodeBinaryMessage({
    ...identity,
    kind: "results",
    records: [
      {
        kind: "previewNote",
        note: { voice: 0, note: 60, velocity: 64, dot: 0, start: 0, end: 1 },
      },
      { kind: "bytes", bytes: new Uint8Array([1]) },
      { kind: "previewStatus", done: true, voiceDots: [0, 0, 0, 0], ms: 0 },
    ],
  })
  expect(() => reader.accept(packet)).toThrow(/record/)
  expect(reader.notes).toEqual([])
  expect(reader.nextRun).toBe(0)
})
