import {
  type BinaryErrorCode,
  type BinaryIdentity,
  BinaryProtocolError,
  type BinaryResult,
  decodeBinaryMessage,
  encodeBinaryMessage,
} from "@midiseq/core"
import { BatchPatchReceiver, BatchResultStream } from "./BatchTransport"

/** Rides with the packet that completes the stream: MIDI export's file buffer. */
export interface BatchAttachment {
  extra: unknown
  transfer: Transferable[]
}
export interface BatchComputation {
  records: Iterator<BinaryResult>
  voiceDots?: number[]
  attachment?: BatchAttachment
}
export type BatchRequest = ReturnType<BatchPatchReceiver["accept"]>
/** Posts a side message (audio pieces, progress) on the worker's own wire. */
export type BatchReply = (extra: unknown, transfer?: Transferable[]) => void
/**
 * The side channel: how a worker's wire wraps the binary packets, when the
 * wire carries more than the packet alone (#391).
 */
export interface BatchSideChannel {
  /**
   * Wraps a reply packet in the wire's message. Default: the packet itself,
   * transferred. An attachment is only present on the completing packet.
   */
  wrap?: (
    packet: ArrayBuffer,
    attachment?: BatchAttachment,
  ) => { message: unknown; transfer: Transferable[] }
  /**
   * Picks the packet out of an inbound message, or consumes a message of the
   * wire's own (an audio write credit) and returns null. Default: the message
   * is the packet. Runs before the busy check, so credits reach an active
   * job. Throwing fails the worker, like a malformed packet.
   */
  unwrap?: (message: unknown) => ArrayBuffer | null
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
 *
 * Resident patch state is committed by `accept` only after the busy check,
 * so a request rejected as busy cannot move the revision the next delta
 * builds on (#391).
 */
export class BatchWorkerEndpoint {
  private readonly patches = new BatchPatchReceiver()
  // The stream owns the run counter; see BatchResultStream.nextRun.
  private stream: {
    identity: BinaryIdentity
    result: BatchResultStream
    attachment?: BatchAttachment
  } | null = null
  private processing = false
  private readonly reply: BatchReply
  constructor(
    private readonly compute: (
      request: BatchRequest,
      reply: BatchReply,
    ) => Promise<BatchComputation>,
    private readonly post: (message: unknown, transfer: Transferable[]) => void,
    private readonly channel: BatchSideChannel = {},
  ) {
    this.reply = (extra, transfer = []) => this.post(extra, transfer)
  }
  private send(packet: ArrayBuffer, attachment?: BatchAttachment) {
    const { message, transfer } = this.channel.wrap
      ? this.channel.wrap(packet, attachment)
      : { message: packet, transfer: [packet] }
    this.post(message, transfer)
  }
  async receive(message: unknown) {
    const buffer = this.channel.unwrap
      ? this.channel.unwrap(message)
      : (message as ArrayBuffer)
    if (buffer === null) return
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
        result = await this.compute(request, this.reply)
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
        attachment: result.attachment,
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
    this.send(buffer, done ? active.attachment : undefined)
  }
}
export const sameJob = (a: BinaryIdentity, b: BinaryIdentity) =>
  a.sequence === b.sequence &&
  a.revision === b.revision &&
  a.job === b.job &&
  a.engine === b.engine

/**
 * The whole worker entry: one endpoint on `self`. A rejected receive is
 * rethrown from a timer because event dispatch does not forward rejected
 * async handlers to Worker.onerror.
 */
export const installBatchWorker = (endpoint: BatchWorkerEndpoint) => {
  self.onmessage = ({ data }: MessageEvent<unknown>) =>
    endpoint.receive(data).catch((error) => {
      setTimeout(() => {
        throw error
      }, 0)
    })
  self.onmessageerror = () => {
    throw new Error("Batch message could not be read")
  }
}
/** The plain wire: every message is posted as-is with its transfer list. */
export const postToPage = (message: unknown, transfer: Transferable[]) =>
  self.postMessage(message, { transfer })
