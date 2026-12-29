/**
 * Hands an audition's sound to native a chunk at a time (#466), through the
 * shared buffer native posted (nativeBridge.ts "Audition sound"): a chunk is
 * written into a free slot, announced by an `auditionAudio` message naming
 * the slot, and the slot is free again once native answers that message.
 * Native copies the slot before it answers (EditorBridge::HandleAuditionAudio),
 * so a slot is never written while native reads it. A chunk waits for a slot
 * when all are in flight; chunks go out in the order they are given.
 * Chunks go out one round trip at a time, so a chunk whose audition is over
 * by its turn (`live`) is dropped, not sent: a cut audition's queued rest
 * would otherwise hold up the next audition's first chunk.
 * An answer can be lost: native's outbox drops what it queued when the
 * webview falls behind (PuncherDev::FlushEditorOutbox, BridgeOutbox). A
 * chunk unanswered after AUDITION_ANSWER_MS counts as refused and its slot
 * as free, or every later audition would wait on it for good, silent.
 */
import {
  AUDITION_SLOT_FRAMES,
  AUDITION_SLOTS,
  type BridgeConnection,
} from "./nativeBridge"

/** How a chunk went: taken, or refused (stale: the audition is over). */
export type ChunkOutcome = "ok" | "refused"

/** How long a chunk waits for native's answer before it counts as lost:
 * far past a round trip (a few ms), far short of a click's patience. */
export const AUDITION_ANSWER_MS = 1000

export class AuditionStream {
  // the request each busy slot waits on; null: free
  private readonly busy: (number | null)[] = Array(AUDITION_SLOTS).fill(null)
  private readonly answers = new Map<
    number,
    {
      resolve: (outcome: ChunkOutcome) => void
      timer: ReturnType<typeof setTimeout>
    }
  >()
  private freed: (() => void)[] = []
  // chunks go out one after another, in order
  private queue: Promise<unknown> = Promise.resolve()
  private readonly unsubscribe: () => void

  constructor(
    private readonly connection: BridgeConnection,
    private readonly slots: () => Float32Array | null,
  ) {
    this.unsubscribe = connection.subscribe((message) => {
      if (message.type !== "ack" && message.type !== "error") return
      if (message.requestId === null) return
      this.answer(message.requestId, message.type === "ack" ? "ok" : "refused")
    })
  }

  // frees the slot `requestId` holds and settles its chunk
  private answer(requestId: number, outcome: ChunkOutcome) {
    const slot = this.busy.indexOf(requestId)
    if (slot < 0) return
    this.busy[slot] = null
    const answer = this.answers.get(requestId)
    if (answer !== undefined) {
      clearTimeout(answer.timer)
      answer.resolve(outcome)
    }
    this.answers.delete(requestId)
    const waiting = this.freed
    this.freed = []
    for (const wake of waiting) wake()
  }

  /**
   * Sends `samples` (interleaved stereo, at most AUDITION_SLOT_FRAMES
   * frames) as frames `at` on of audition `audition`. Resolves once native
   * answers: "refused" when it didn't take the chunk (or there is no
   * buffer), and the audition's later chunks are then pointless. Not sent
   * at all, and "refused", if `live` says the audition is over by its turn.
   */
  send(
    audition: number,
    at: number,
    samples: Float32Array,
    total: number,
    sampleRate: number,
    live: () => boolean = () => true,
  ): Promise<ChunkOutcome> {
    const sent = this.queue.then(() =>
      live()
        ? this.sendNow(audition, at, samples, total, sampleRate)
        : ("refused" as const),
    )
    this.queue = sent
    return sent
  }

  private async sendNow(
    audition: number,
    at: number,
    samples: Float32Array,
    total: number,
    sampleRate: number,
  ): Promise<ChunkOutcome> {
    let slot = this.busy.indexOf(null)
    while (slot < 0) {
      await new Promise<void>((wake) => this.freed.push(wake))
      slot = this.busy.indexOf(null)
    }
    const memory = this.slots()
    const frames = samples.length / 2
    if (memory === null || frames > AUDITION_SLOT_FRAMES) return "refused"
    memory.set(samples, slot * AUDITION_SLOT_FRAMES * 2)
    // recorded first: a synchronous bridge answers inside send
    const requestId = this.connection.lastRequestId + 1
    this.busy[slot] = requestId
    const answered = new Promise<ChunkOutcome>((resolve) =>
      this.answers.set(requestId, {
        resolve,
        timer: setTimeout(
          () => this.answer(requestId, "refused"),
          AUDITION_ANSWER_MS,
        ),
      }),
    )
    this.connection.send({
      type: "auditionAudio",
      audition,
      slot,
      at,
      frames,
      total,
      sampleRate,
    })
    return answered
  }

  dispose() {
    this.unsubscribe()
    for (const { resolve, timer } of this.answers.values()) {
      clearTimeout(timer)
      resolve("refused")
    }
    this.answers.clear()
  }
}
