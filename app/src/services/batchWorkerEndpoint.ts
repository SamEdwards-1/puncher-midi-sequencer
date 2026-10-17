import {
  type BinaryErrorCode,
  type BinaryIdentity,
  BinaryProtocolError,
  type BinaryResult,
  decodeBinaryMessage,
  encodeBinaryMessage,
} from "@midiseq/core"
import { BatchPatchReceiver, BatchResultStream } from "./batchTransport"

export interface BatchComputation {
  records: Iterator<BinaryResult>
  voiceDots?: number[]
}
/**
 * Serial initialization/jobs and credit-driven egress; no unbounded message backlog.
 *
 * The endpoint is the one place the batch contract is enforced for every
 * worker, so it must survive a client that does not serialise its sends: a
 * request or continuation that does not belong to the active stream is
 * answered with that packet's own identity and leaves the stream alone. Only
 * an error inside the active stream itself tears it down. (#372)
 *
 * Error codes tell the client what failed: "engine" means compute threw and
 * the worker is intact, so the client keeps it; any other code means the
 * request or the stream is unusable and the client restarts. (#374)
 */
export class BatchWorkerEndpoint {
  private readonly patches = new BatchPatchReceiver()
  // The stream owns the run counter; see BatchResultStream.nextRun.
  private stream: {
    identity: BinaryIdentity
    result: BatchResultStream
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
    const reject = (code: BinaryErrorCode, error: unknown) =>
      this.send(
        encodeBinaryMessage({
          ...identity,
          kind: "error",
          records: [
            {
              kind: "error",
              code,
              message: error instanceof Error ? error.message : String(error),
              record: null,
            },
          ],
        }),
      )
    if (packet.kind !== "commands")
      return reject("malformed", "Expected binary batch commands")
    const command = packet.records[0]
    if (packet.records.length === 1 && command?.kind === "continue") {
      const active = this.stream
      if (
        !active ||
        active.result.nextRun !== packet.run ||
        !sameJob(active.identity, packet)
      )
        return reject("stale", "Stale batch continuation")
      try {
        this.advance(packet.run)
      } catch (error) {
        this.stream = null
        reject("internal", error)
      }
      return
    }
    if (this.processing || this.stream)
      return reject("limit", "Batch worker busy")
    this.processing = true
    try {
      const request = this.patches.accept(buffer)
      const start = performance.now()
      let result: BatchComputation
      try {
        result = await this.compute(request)
      } catch (error) {
        reject(
          error instanceof BinaryProtocolError ? error.code : "engine",
          error,
        )
        return
      }
      this.stream = {
        identity: request.identity,
        result: new BatchResultStream(
          request.identity,
          result.records,
          result.voiceDots ?? [0, 0, 0, 0],
          performance.now() - start,
        ),
      }
      this.advance(0)
    } catch (error) {
      // Only a stream this request created can be active here: nothing else
      // reaches this point while another stream is open.
      this.stream = null
      reject("internal", error)
    } finally {
      this.processing = false
    }
  }
  private advance(run: number) {
    const active = this.stream
    if (!active) throw new Error("No batch stream")
    const { buffer, done } = active.result.next(run)
    if (done) this.stream = null
    this.send(buffer)
  }
}
export const sameJob = (a: BinaryIdentity, b: BinaryIdentity) =>
  a.sequence === b.sequence &&
  a.revision === b.revision &&
  a.job === b.job &&
  a.engine === b.engine
