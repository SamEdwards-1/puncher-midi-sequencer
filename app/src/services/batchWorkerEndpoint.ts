import {
  type BinaryIdentity,
  type BinaryResult,
  decodeBinaryMessage,
  encodeBinaryMessage,
} from "@midiseq/core"
import { BatchPatchReceiver, BatchResultStream } from "./batchTransport"

export interface BatchComputation {
  records: Iterator<BinaryResult>
  voiceDots?: number[]
}
/** Serial initialization/jobs and credit-driven egress; no unbounded message backlog. */
export class BatchWorkerEndpoint {
  private readonly patches = new BatchPatchReceiver()
  private stream: {
    identity: BinaryIdentity
    result: BatchResultStream
    run: number
  } | null = null
  private processing = false
  constructor(
    private readonly compute: (
      request: ReturnType<BatchPatchReceiver["accept"]>,
    ) => Promise<BatchComputation>,
    private readonly send: (buffer: ArrayBuffer) => void,
  ) {}
  async receive(buffer: ArrayBuffer) {
    const packet = decodeBinaryMessage(buffer)
    const { kind: _kind, records: _records, ...identity } = packet
    try {
      if (packet.kind !== "commands")
        throw new Error("Expected binary batch commands")
      const command = packet.records[0]
      if (packet.records.length === 1 && command?.kind === "continue") {
        const active = this.stream
        if (
          !active ||
          active.run !== packet.run ||
          !sameJob(active.identity, packet)
        )
          throw new Error("Stale batch continuation")
        this.advance(packet.run)
        return
      }
      if (this.processing || this.stream) throw new Error("Batch worker busy")
      const request = this.patches.accept(buffer)
      this.processing = true
      const start = performance.now()
      let result: BatchComputation
      try {
        result = await this.compute(request)
      } finally {
        this.processing = false
      }
      this.stream = {
        identity: request.identity,
        result: new BatchResultStream(
          request.identity,
          result.records,
          result.voiceDots ?? [0, 0, 0, 0],
          performance.now() - start,
        ),
        run: 0,
      }
      this.advance(0)
    } catch (error) {
      this.stream = null
      this.send(
        encodeBinaryMessage({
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
        }),
      )
    }
  }
  private advance(run: number) {
    const active = this.stream
    if (!active) throw new Error("No batch stream")
    const { buffer, done } = active.result.next(run)
    active.run++
    if (done) this.stream = null
    this.send(buffer)
  }
}
export const sameJob = (a: BinaryIdentity, b: BinaryIdentity) =>
  a.sequence === b.sequence &&
  a.revision === b.revision &&
  a.job === b.job &&
  a.engine === b.engine
