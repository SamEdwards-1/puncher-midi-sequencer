import type { MidiImportOptions, PatchJSON } from "@midiseq/core"
import type {
  ImportAnalysis,
  MidiImportPreview,
  MidiImportReply,
  MidiImportRequest,
} from "./midiImportProtocol"

export class MidiImportCancelled extends Error {}
type Pending = {
  resolve: (reply: MidiImportReply) => void
  reject: (error: Error) => void
}
type Plan = {
  request: Extract<MidiImportRequest, { kind: "plan" }>
  resolve: (analysis: ImportAnalysis | null) => void
  reject: (error: Error) => void
}

/** One file, one thread, one active plan plus the latest queued options. */
export class MidiImportSession {
  private worker: Worker | null = null
  private nextId = 0
  private pending = new Map<number, Pending>()
  private active: Plan | null = null
  private queued: Plan | null = null
  private ended = false
  get disposed() {
    return this.ended
  }

  constructor(
    private readonly createWorker = () =>
      new Worker(new URL("./midiImport.worker.ts", import.meta.url), {
        type: "module",
      }),
  ) {}

  private start() {
    if (this.ended) throw new MidiImportCancelled("Import closed")
    if (this.worker !== null) return this.worker
    const worker = this.createWorker()
    this.worker = worker
    worker.onmessage = ({ data }: MessageEvent<MidiImportReply>) => {
      if (this.ended) return
      if (this.active?.request.id === data.id) {
        const active = this.active
        this.active = null
        if (data.kind === "error") active.reject(new Error(data.message))
        else if (data.kind === "plan")
          active.resolve(this.queued === null ? data.analysis : null)
        else {
          const error = new Error("Unexpected MIDI planning reply")
          active.reject(error)
          this.fail(error)
          return
        }
        if (this.queued !== null) {
          this.active = this.queued
          this.queued = null
          this.post(this.active.request)
        }
        return
      }
      const pending = this.pending.get(data.id)
      if (pending === undefined) return
      this.pending.delete(data.id)
      if (data.kind === "error") pending.reject(new Error(data.message))
      else pending.resolve(data)
    }
    worker.onerror = (event) => {
      event.preventDefault()
      this.fail(
        new Error(event.message || "MIDI import worker stopped unexpectedly"),
      )
    }
    worker.onmessageerror = () =>
      this.fail(new Error("MIDI import reply could not be read"))
    return worker
  }

  private post(request: MidiImportRequest, transfer: Transferable[] = []) {
    try {
      this.start().postMessage(request, { transfer })
    } catch (error) {
      this.fail(error instanceof Error ? error : new Error(String(error)))
    }
  }

  private request(request: MidiImportRequest, transfer: Transferable[] = []) {
    return new Promise<MidiImportReply>((resolve, reject) => {
      if (this.ended) {
        reject(new MidiImportCancelled("Import closed"))
        return
      }
      this.pending.set(request.id, { resolve, reject })
      this.post(request, transfer)
    })
  }

  async open(bytes: Uint8Array<ArrayBuffer>): Promise<MidiImportPreview> {
    const reply = await this.request(
      { id: ++this.nextId, kind: "open", bytes },
      [bytes.buffer],
    )
    if (reply.kind !== "open") throw new Error("Unexpected MIDI open reply")
    return reply.preview
  }

  plan(
    size: number,
    options: MidiImportOptions,
  ): Promise<ImportAnalysis | null> {
    return new Promise((resolve, reject) => {
      if (this.ended) {
        reject(new MidiImportCancelled("Import closed"))
        return
      }
      const next: Plan = {
        request: { id: ++this.nextId, kind: "plan", size, options },
        resolve,
        reject,
      }
      if (this.active !== null) {
        // Settle superseded callers immediately, retaining only the active job
        // identity until its reply allows the newest options onto the worker.
        this.active.resolve(null)
        this.queued?.resolve(null)
        this.queued = next
      } else {
        this.active = next
        this.post(next.request)
      }
    })
  }

  async apply(
    patch: PatchJSON,
    options: MidiImportOptions,
  ): Promise<PatchJSON> {
    const reply = await this.request({
      id: ++this.nextId,
      kind: "apply",
      patch,
      options,
    })
    if (reply.kind !== "apply") throw new Error("Unexpected MIDI apply reply")
    return reply.patch
  }

  private fail(error: Error) {
    if (this.ended) return
    this.ended = true
    this.worker?.terminate()
    this.worker = null
    for (const pending of this.pending.values()) pending.reject(error)
    this.pending.clear()
    this.active?.reject(error)
    this.queued?.reject(error)
    this.active = this.queued = null
  }

  dispose() {
    this.fail(new MidiImportCancelled("Import closed"))
  }
}
