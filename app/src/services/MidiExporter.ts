import { FileService, FileStream, MIDI_FILE } from "./FileService"
import type { MidiExportReply, MidiExportRequest } from "./midiExportProtocol"

export class MidiExportCancelled extends Error {}

/** Menu exports have their own thread; they never queue behind playback or drag-out. */
export class MidiExporter {
  private active: { cancel: () => void } | null = null
  private disposed = false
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
        worker?.terminate()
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
      // Snapshot settings/patch before the picker yields to edits elsewhere.
      const snapshot = structuredClone(request)
      stream = await Promise.race([destination, cancellation])
      if (stream === null) return null
      worker = this.createWorker()
      const bytes = await Promise.race([
        new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => {
          if (worker === null) throw new Error("MIDI export worker unavailable")
          worker.onmessage = ({ data }: MessageEvent<MidiExportReply>) => {
            if (
              data?.kind === "done" &&
              data.buffer instanceof ArrayBuffer &&
              data.buffer.byteLength >= 14
            )
              resolve(new Uint8Array(data.buffer))
            else if (data?.kind === "error") reject(new Error(data.message))
            else reject(new Error("Invalid MIDI export reply"))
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
          worker.postMessage(snapshot)
        }),
        cancellation,
      ])
      worker.terminate()
      worker = null
      await Promise.race([stream.write(bytes), cancellation])
      return await Promise.race([stream.close(), cancellation])
    } catch (error) {
      cancelled = true
      const cleanup = abort(stream ?? acquired)
      // Opening a native writable can still be pending. Its eventual abort
      // must not delay settlement of a cancelled/disposed export request.
      if (error instanceof MidiExportCancelled) void cleanup
      else await Promise.race([cleanup, cancellation])
      throw error
    } finally {
      worker?.terminate()
      if (this.active === job) {
        this.active = null
        this.changed(null)
      }
    }
  }

  dispose() {
    this.disposed = true
    this.cancel()
    this.listeners.clear()
  }
}
