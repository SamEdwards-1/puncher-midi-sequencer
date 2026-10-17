import {
  type BinaryResult,
  createDefaultPatch,
  decodeBinaryMessage,
} from "@midiseq/core"
import { describe, expect, it } from "vitest"
import { BatchWorkerEndpoint } from "./BatchWorkerEndpoint"
import { BatchPatchSender, continueBatch } from "./batchTransport"

// More records than one chunk carries, so a stream stays open after its first reply.
function* dots(count: number): Iterator<BinaryResult> {
  for (let i = 0; i < count; i++)
    yield { kind: "previewDot", dot: { voice: 0, dot: i, start: 0 } }
}

const patch = createDefaultPatch()

const setup = (
  compute: () => Promise<{ records: Iterator<BinaryResult> }> = async () => ({
    records: dots(300),
  }),
) => {
  const sent: ArrayBuffer[] = []
  const endpoint = new BatchWorkerEndpoint(compute, (message) =>
    sent.push(message as ArrayBuffer),
  )
  const sender = new BatchPatchSender()
  const request = (job: number) =>
    sender.encode(job, job, patch, {
      kind: "preview",
      mode: "step",
      step: 0,
      accentAmount: 20,
      budget: 256,
    })
  const reply = (index: number) => decodeBinaryMessage(sent[index])
  return { endpoint, sent, request, reply }
}

describe("BatchWorkerEndpoint", () => {
  it("busy_request_does_not_discard_active_stream", async () => {
    const { endpoint, sent, request, reply } = setup()
    await endpoint.receive(request(1))
    const first = reply(0)
    expect(first).toMatchObject({ kind: "results", job: 1, run: 0 })
    if (first.kind !== "results") throw new Error("Expected results")
    expect(first.records.at(-1)).toMatchObject({ done: false })

    await endpoint.receive(request(2))
    const busy = reply(1)
    expect(busy).toMatchObject({
      kind: "error",
      job: 2,
      sequence: 2,
      run: 0,
    })
    if (busy.kind !== "error") throw new Error("Expected error")
    expect(busy.records[0].message).toBe("Batch worker busy")

    const { kind: _kind, records: _records, ...identity } = first
    await endpoint.receive(continueBatch(identity, 1))
    expect(sent).toHaveLength(3)
    const rest = reply(2)
    expect(rest).toMatchObject({ kind: "results", job: 1, run: 1 })
    if (rest.kind !== "results") throw new Error("Expected results")
    expect(rest.records.at(-1)).toMatchObject({ done: true })
  })

  it("stale_continuation_is_rejected_without_killing_stream", async () => {
    const { endpoint, request, reply } = setup()
    await endpoint.receive(request(1))
    const first = reply(0)
    const { kind: _kind, records: _records, ...identity } = first

    await endpoint.receive(continueBatch(identity, 5))
    const stale = reply(1)
    expect(stale).toMatchObject({ kind: "error", job: 1, run: 5 })
    if (stale.kind !== "error") throw new Error("Expected error")
    expect(stale.records[0].message).toBe("Stale batch continuation")

    await endpoint.receive(continueBatch(identity, 1))
    const rest = reply(2)
    expect(rest).toMatchObject({ kind: "results", job: 1, run: 1 })
    if (rest.kind !== "results") throw new Error("Expected results")
    expect(rest.records.at(-1)).toMatchObject({ done: true })
  })

  it("compute_error_reply_carries_request_identity", async () => {
    let calls = 0
    const { endpoint, request, reply } = setup(async () => {
      if (++calls === 1) throw new Error("Engine exploded")
      return { records: dots(1) }
    })
    await endpoint.receive(request(7))
    const failed = reply(0)
    expect(failed).toMatchObject({
      kind: "error",
      sequence: 1,
      revision: 7,
      job: 7,
      run: 0,
      engine: null,
    })
    if (failed.kind !== "error") throw new Error("Expected error")
    // "engine" tells the client the worker is intact and only this job failed.
    expect(failed.records[0]).toMatchObject({
      code: "engine",
      message: "Engine exploded",
    })

    // The failed job left the endpoint free for the next one.
    await endpoint.receive(request(8))
    expect(reply(1)).toMatchObject({ kind: "results", job: 8, run: 0 })
  })
})
