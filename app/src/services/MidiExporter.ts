import { decodeBinaryMessage, type PatchJSON } from "@midiseq/core"
import { BATCH_CHUNK, BatchPatchSender } from "./BatchTransport"
import { FileService, FileStream, MIDI_FILE } from "./FileService"
import {
  MIN_MIDI_FILE_BYTES,
  type MidiExportRequest,
  type MidiExportWireReply,
} from "./midiExportProtocol"
import { snapshotExportPatch } from "./snapshotExportPatch"

export class MidiExportCancelled extends Error {}

/** Menu exports have their own thread; they never queue behind playback or drag-out. */
export class MidiExporter {
  private active: { cancel: () => void } | null = null
  private disposed = false
  private worker: Worker | null = null
  private sender = new BatchPatchSender()
  private patchSnapshot: PatchJSON | null = null
  private nextId = 0
  private idle: ReturnType<typeof setTimeout> | null = null
  private endWorker() {
    if (this.idle !== null) clearTimeout(this.idle)
    this.idle = null
    this.worker?.terminate()
    this.worker = null
    this.sender = new BatchPatchSender()
    this.patchSnapshot = null
  }
  private listeners = new Set<() => void>()
  private name: string | null = null

  constructor(
    private readonly createWorker = () =>
      new Worker(new URL("./midiExport.worker.ts", import.meta.url), {
        type: "module",
      }),
  ) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
  snapshot = () => this.name
  private changed(name: string | null) {
    this.name = name
    for (const listener of this.listeners) listener()
  }
  cancel = () => this.active?.cancel()

  async save(
    fileService: FileService,
    name: string,
    request: MidiExportRequest,
  ) {
    if (this.disposed) throw new MidiExportCancelled("Export closed")
    this.cancel()
    let worker: Worker | null = null
    let stream: FileStream | null = null
    let acquired: FileStream | null = null
    let released = false
    const abort = async (picked: FileStream | null) => {
      if (picked === null || released) return
      released = true
      await picked.abort().catch(() => {})
    }
    let cancelled = false
    let rejectCancel!: (error: Error) => void
    const cancellation = new Promise<never>((_, reject) => {
      rejectCancel = reject
    })
    const job = {
      cancel: () => {
        cancelled = true
        if (worker !== null && worker === this.worker) this.endWorker()
        rejectCancel(new MidiExportCancelled("Export cancelled"))
        if (this.active === job) {
          this.active = null
          this.changed(null)
        }
      },
    }
    this.active = job
    try {
      // Call the picker before any await, while the initiating gesture is active.
      const destination = fileService.streamCopyLater(name, MIDI_FILE)
      // A picker can resolve after cancellation/disposal: release its destination too.
      void destination.then(
        (picked) => {
          acquired = picked
          if (cancelled) void abort(picked)
        },
        () => {},
      )
      this.changed(name)
      // Encode while the initiating values are still current. The owned packet is
      // the snapshot, so a dense patch is not cloned and then encoded a second time.
      if (
        Object.keys(request).some(
          (key) => !["patch", "options", "step"].includes(key),
        )
      )
        throw new Error("Invalid MIDI export request")
      const id = ++this.nextId
      const sender = this.sender
      const preparedWorker = this.worker
      if (this.idle !== null) clearTimeout(this.idle)
      this.idle = null
      const patchSnapshot = snapshotExportPatch(
        request.patch,
        this.patchSnapshot,
      )
      const prepared = sender.prepare(id, id, patchSnapshot, {
        kind: "export",
        options: request.options,
        step: request.step,
        budget: BATCH_CHUNK,
      })
      const packet = prepared.buffer
      const identity = prepared.identity
      stream = await Promise.race([destination, cancellation])
      if (cancelled) throw new MidiExportCancelled("Export cancelled")
      if (stream === null) return null
      if (this.worker !== preparedWorker)
        throw new Error(
          "MIDI worker restarted while choosing destination; retry export",
        )
      this.worker ??= this.createWorker()
      worker = this.worker
      const bytes = await Promise.race([
        new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => {
          if (worker === null) throw new Error("MIDI export worker unavailable")
          worker.onmessage = ({ data }: MessageEvent<MidiExportWireReply>) => {
            if (cancelled || this.worker !== worker) return
            try {
              if (!(data?.packet instanceof ArrayBuffer))
                throw new Error("Invalid MIDI export reply")
              const reply = decodeBinaryMessage(data.packet)
              if (
                reply.job !== identity.job ||
                reply.revision !== identity.revision ||
                reply.sequence !== identity.sequence ||
                reply.run !== 0 ||
                reply.engine !== null
              )
                return
              if (reply.kind === "error")
                throw new Error(reply.records[0].message)
              if (
                reply.kind !== "results" ||
                reply.records.length !== 1 ||
                reply.records[0].kind !== "previewStatus" ||
                !reply.records[0].done ||
                !(data.buffer instanceof ArrayBuffer) ||
                data.buffer.byteLength < MIN_MIDI_FILE_BYTES
              )
                throw new Error("Invalid MIDI export reply")
              resolve(new Uint8Array(data.buffer))
            } catch (error) {
              reject(error)
            }
          }
          worker.onerror = (event) => {
            event.preventDefault()
            reject(
              new Error(
                event.message || "MIDI export worker stopped unexpectedly",
              ),
            )
          }
          worker.onmessageerror = () =>
            reject(new Error("MIDI export reply could not be read"))
          // Commit before posting: the next export's delta must build on what
          // was sent. A post that throws ends the worker, resetting the sender.
          prepared.commit()
          this.patchSnapshot = patchSnapshot
          worker.postMessage(packet, [packet])
        }),
        cancellation,
      ])
      if (cancelled) throw new MidiExportCancelled("Export cancelled")
      worker.onmessage = null
      const idleWorker = worker
      worker.onerror = (event) => {
        event.preventDefault()
        if (this.worker === idleWorker) this.endWorker()
      }
      worker.onmessageerror = () => {
        if (this.worker === idleWorker) this.endWorker()
      }
      worker = null
      this.idle = setTimeout(() => this.endWorker(), 30_000)
      await Promise.race([stream.write(bytes), cancellation])
      return await Promise.race([stream.close(), cancellation])
    } catch (error) {
      cancelled = true
      if (worker !== null && worker === this.worker) this.endWorker()
      const cleanup = abort(stream ?? acquired)
      // Opening a native writable can still be pending. Its eventual abort
      // must not delay settlement of a cancelled/disposed export request.
      if (error instanceof MidiExportCancelled) void cleanup
      else await Promise.race([cleanup, cancellation])
      throw error
    } finally {
      if (worker !== null && worker === this.worker) this.endWorker()
      if (this.active === job) {
        if (this.worker !== null && worker === null && this.idle === null)
          this.idle = setTimeout(() => this.endWorker(), 30_000)
        this.active = null
        this.changed(null)
      }
    }
  }

  dispose() {
    this.disposed = true
    this.cancel()
    this.endWorker()
    this.listeners.clear()
  }
}
