import {
  EngineEvent,
  inspectBinaryMessage,
  MidiExportOptions,
  PatchJSON,
  previewsAlike,
  StepIndex,
} from "@midiseq/core"
import {
  BATCH_CHUNK,
  BatchPatchSender,
  BatchResultReader,
  continueBatch,
  reasonOf,
  workerErrorCode,
} from "./BatchTransport"
import type { PreparedStepPreview } from "./previewResult"

export type StepWorkJob =
  | {
      id: number
      kind: "preview" | "events"
      patch: PatchJSON
      step: StepIndex
      accentAmount: number
    }
  | {
      id: number
      kind: "midi"
      patch: PatchJSON
      step: StepIndex
      options: MidiExportOptions
    }

export type StepWorkResult =
  | { id: number; kind: "preview"; preview: PreparedStepPreview }
  | { id: number; kind: "events"; events: EngineEvent[] }
  | { id: number; kind: "midi"; bytes: Uint8Array }

export type ShownStepPreview = PreparedStepPreview & {
  status?: "pending" | "unavailable"
}
const EMPTY_PENDING: ShownStepPreview = {
  notes: [],
  collisions: [],
  dots: [],
  revision: null,
  voiceDots: [0, 0, 0, 0],
  status: "pending",
}
const EMPTY_UNAVAILABLE: ShownStepPreview = {
  notes: [],
  collisions: [],
  dots: [],
  revision: null,
  voiceDots: [0, 0, 0, 0],
  status: "unavailable",
}

type PreviewJob = Extract<StepWorkJob, { kind: "preview" | "events" }>
type MidiJob = Extract<StepWorkJob, { kind: "midi" }>

/**
 * Optional visual and step-file work. A worker is started only on demand.
 *
 * Two kinds of error reach `onmessage` (#374): an "engine" error reply means
 * the worker computed nothing for this one job but is otherwise intact, so
 * the job is marked unavailable and the worker kept; anything else (a bad
 * reply, a revision mismatch, a crash) is a protocol failure that ends the
 * worker and arms the restart backoff. Both keep their reason in `error`.
 */
export class StepWork {
  private worker: Worker | null = null
  private failed = false
  private failures = 0
  private retryAt = 0
  private lastError: string | null = null
  /** Why the worker last failed or refused a job; null until it has. */
  get error() {
    return this.lastError
  }
  private recover() {
    if (this.failed && !this.disposed && performance.now() >= this.retryAt)
      this.failed = false
  }
  private disposed = false
  private nextId = 0
  private sender = new BatchPatchSender()
  private reader: BatchResultReader | null = null
  private active: StepWorkJob | null = null
  private pendingPreview: PreviewJob | null = null
  private pendingEvents: PreviewJob | null = null
  private pendingMidi: MidiJob | null = null
  private eventReply: {
    id: number
    resolve: (events: EngineEvent[] | null) => void
  } | null = null
  private midiReply: {
    id: number
    resolve: (bytes: Uint8Array | null) => void
  } | null = null
  private listeners = new Set<() => void>()
  private version = 0
  private kept: {
    patch: PatchJSON
    step: StepIndex
    accentAmount: number
    preview: PreparedStepPreview
    // from requestSparePreview: found by its own patch alone, never a
    // step's last picture, being of a patch that isn't the step's
    spare: boolean
  }[] = []
  // the preview jobs requestSparePreview asked for, as they go from waiting
  // to running to kept; a WeakSet, so a job replaced or failed leaves nothing
  private spareJobs = new WeakSet<StepWorkJob>()
  // Requests completed by the worker; useful when checking duplicate work.
  made = 0

  constructor(
    private readonly createWorker = () =>
      new Worker(new URL("./stepWork.worker.ts", import.meta.url), {
        type: "module",
      }),
  ) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  snapshot = () => this.version

  /** A render-time lookup only; a missing result keeps this step's last picture. */
  readPreview(
    patch: PatchJSON,
    step: StepIndex,
    accentAmount: number,
  ): ShownStepPreview {
    return (
      this.kept.find(
        (each) =>
          each.step === step &&
          each.accentAmount === accentAmount &&
          previewsAlike(each.patch, patch),
      )?.preview ??
      this.kept.find((each) => each.step === step && !each.spare)?.preview ??
      (this.failed ? EMPTY_UNAVAILABLE : EMPTY_PENDING)
    )
  }

  /** The preview of exactly this patch and step, if one has been made. */
  findPreview(
    patch: PatchJSON,
    step: StepIndex,
    accentAmount: number,
  ): PreparedStepPreview | undefined {
    return this.kept.find(
      (each) =>
        each.step === step &&
        each.accentAmount === accentAmount &&
        previewsAlike(each.patch, patch),
    )?.preview
  }

  /**
   * As requestPreview, but never in place of a preview already waiting, as
   * requestPreview's newer request would be: for a picture that can wait its
   * turn. Its caller asks again as each preview lands (`subscribe`).
   */
  requestSparePreview(patch: PatchJSON, step: StepIndex, accentAmount: number) {
    if (this.pendingPreview === null)
      this.queuePreview(patch, step, accentAmount, true)
  }

  requestPreview(patch: PatchJSON, step: StepIndex, accentAmount: number) {
    this.queuePreview(patch, step, accentAmount, false)
  }

  private queuePreview(
    patch: PatchJSON,
    step: StepIndex,
    accentAmount: number,
    spare: boolean,
  ) {
    this.recover()
    if (
      this.disposed ||
      this.failed ||
      this.kept.some(
        (each) =>
          each.step === step &&
          each.accentAmount === accentAmount &&
          previewsAlike(each.patch, patch),
      )
    )
      return
    const alike = (job: StepWorkJob | null) =>
      job?.kind === "preview" &&
      job.step === step &&
      job.accentAmount === accentAmount &&
      previewsAlike(job.patch, patch)
    if (alike(this.active) || alike(this.pendingPreview)) return
    this.pendingPreview = {
      id: ++this.nextId,
      kind: "preview",
      patch,
      step,
      accentAmount,
    }
    if (spare) this.spareJobs.add(this.pendingPreview)
    this.pump()
  }

  /** A newer audition replaces an older queued one. The player also checks its token. */
  prepareEvents(patch: PatchJSON, step: StepIndex, accentAmount: number) {
    this.recover()
    if (this.disposed || this.failed) return Promise.resolve(null)
    this.eventReply?.resolve(null)
    return new Promise<EngineEvent[] | null>((resolve) => {
      const id = ++this.nextId
      this.eventReply = { id, resolve }
      this.pendingEvents = {
        id,
        kind: "events",
        patch,
        step,
        accentAmount,
      }
      this.pump()
    })
  }

  /** Only the most recently approached step is prepared for drag-out. */
  prepareMidi(patch: PatchJSON, step: StepIndex, options: MidiExportOptions) {
    this.recover()
    if (this.disposed || this.failed) return Promise.resolve(null)
    this.midiReply?.resolve(null)
    return new Promise<Uint8Array | null>((resolve) => {
      const id = ++this.nextId
      this.midiReply = { id, resolve }
      this.pendingMidi = {
        id,
        kind: "midi",
        patch,
        step,
        options,
      }
      this.pump()
    })
  }

  private start() {
    if (this.worker !== null) return this.worker
    try {
      const worker = this.createWorker()
      worker.onmessage = ({ data: packet }: MessageEvent<ArrayBuffer>) => {
        if (this.disposed || this.worker !== worker || this.active === null)
          return
        const active = this.active
        let data: StepWorkResult
        try {
          if (inspectBinaryMessage(packet).header.job !== active.id) return
          const reader = this.reader
          if (!reader) throw new Error("Missing batch reader")
          if (!reader.accept(packet)) {
            const next = continueBatch(reader.identity, reader.nextRun)
            worker.postMessage(next, [next])
            return
          }
          data =
            active.kind === "preview"
              ? {
                  id: active.id,
                  kind: "preview",
                  preview: {
                    notes: reader.notes,
                    dots: reader.dots,
                    collisions: reader.collisions,
                    voiceDots: reader.voiceDots,
                    revision: active.id,
                  },
                }
              : active.kind === "events"
                ? { id: active.id, kind: "events", events: reader.events }
                : { id: active.id, kind: "midi", bytes: reader.midiBytes() }
        } catch (error) {
          if (workerErrorCode(packet) === "engine")
            this.refuse(active, reasonOf(error))
          else this.fail(reasonOf(error))
          return
        }
        const job = this.active
        if (
          job.kind === "preview" &&
          (data.kind !== "preview" ||
            data.preview.revision !== job.id ||
            !Array.isArray(data.preview.collisions))
        ) {
          this.fail("Step preview reply did not match its job")
          return
        }
        this.active = null
        this.reader = null
        this.failures = 0
        if (job.kind === "preview" && data.kind === "preview") {
          this.made++
          this.kept.unshift({
            patch: job.patch,
            step: job.step,
            accentAmount: job.accentAmount,
            preview: data.preview,
            spare: this.spareJobs.has(job),
          })
          this.kept.length = Math.min(this.kept.length, 8)
          this.version++
          for (const listener of this.listeners) listener()
        } else if (job.kind === "events" && data.kind === "events") {
          if (this.eventReply?.id === data.id) {
            this.eventReply.resolve(data.events)
            this.eventReply = null
          }
        } else if (job.kind === "midi" && data.kind === "midi") {
          if (this.midiReply?.id === data.id) {
            this.midiReply.resolve(data.bytes)
            this.midiReply = null
          }
        }
        this.pump()
      }
      worker.onerror = (event) => {
        event.preventDefault()
        if (this.worker === worker && !this.disposed)
          this.fail(event.message || "Step worker stopped unexpectedly")
      }
      worker.onmessageerror = () => {
        if (this.worker === worker && !this.disposed)
          this.fail("Step worker reply could not be read")
      }
      this.worker = worker
      return worker
    } catch (error) {
      this.fail(reasonOf(error))
      return null
    }
  }

  private pump() {
    if (this.disposed || this.failed || this.active !== null) return
    const job = this.pendingEvents ?? this.pendingPreview ?? this.pendingMidi
    if (job === null) return
    if (job === this.pendingEvents) this.pendingEvents = null
    else if (job === this.pendingPreview) this.pendingPreview = null
    else this.pendingMidi = null
    const worker = this.start()
    if (worker === null) return
    this.active = job
    try {
      const operation =
        job.kind === "midi"
          ? {
              kind: "export" as const,
              step: job.step,
              options: job.options,
              budget: BATCH_CHUNK,
            }
          : {
              kind: "preview" as const,
              mode:
                job.kind === "events" ? ("events" as const) : ("step" as const),
              step: job.step,
              accentAmount: job.accentAmount,
              budget: BATCH_CHUNK,
            }
      const prepared = this.sender.prepare(job.id, job.id, job.patch, operation)
      const packet = prepared.buffer
      this.reader = new BatchResultReader(prepared.identity, job.kind)
      // Commit before posting: a reply can arrive before the next statement
      // runs, and the next job's delta must build on what was sent. A post
      // that throws fails the worker, which resets the sender anyway.
      prepared.commit()
      worker.postMessage(packet, [packet])
    } catch (error) {
      this.fail(reasonOf(error))
    }
  }

  private note(reason: string) {
    if (this.disposed) return
    this.lastError = reason
    if (import.meta.env.DEV && !import.meta.env.TEST)
      console.warn(`Step work: ${reason}`)
  }

  /** The worker could not do this one job; it stays up for the next. */
  private refuse(job: StepWorkJob, reason: string) {
    this.note(reason)
    this.active = null
    this.reader = null
    if (job.kind === "preview") {
      // Kept as unavailable so the step is not asked for again every render.
      this.kept.unshift({
        patch: job.patch,
        step: job.step,
        accentAmount: job.accentAmount,
        preview: { ...EMPTY_UNAVAILABLE },
        spare: this.spareJobs.has(job),
      })
      this.kept.length = Math.min(this.kept.length, 8)
      this.version++
      for (const listener of this.listeners) listener()
    } else if (job.kind === "events") {
      if (this.eventReply?.id === job.id) {
        this.eventReply.resolve(null)
        this.eventReply = null
      }
    } else if (this.midiReply?.id === job.id) {
      this.midiReply.resolve(null)
      this.midiReply = null
    }
    this.pump()
  }

  private fail(reason: string) {
    this.note(reason)
    this.failed = true
    this.retryAt =
      performance.now() +
      Math.min(30_000, 250 * 2 ** Math.min(this.failures++, 10))
    this.worker?.terminate()
    this.worker = null
    this.active = null
    this.reader = null
    this.sender = new BatchPatchSender()
    this.pendingPreview = null
    this.pendingEvents = null
    this.pendingMidi = null
    this.eventReply?.resolve(null)
    this.midiReply?.resolve(null)
    this.eventReply = null
    this.midiReply = null
    if (!this.disposed) {
      this.version++
      for (const listener of this.listeners) listener()
    }
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.fail("Step work disposed")
    this.listeners.clear()
    this.kept = []
  }
}
