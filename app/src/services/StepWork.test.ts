import {
  type BinaryErrorCode,
  createDefaultPatch,
  decodeBinaryMessage,
  encodeBinaryMessage,
  exportStepMidi,
  inspectBinaryMessage,
  noteCollisions,
  setSequencer,
  setStepNotes,
  setVoice,
} from "@midiseq/core"
import { describe, expect, it, vi } from "vitest"
import { BatchPatchReceiver, BatchResultStream } from "./BatchTransport"
import { stepResultRecords } from "./batchResultRecords"
import { StepWork, StepWorkJob } from "./StepWork"
import { runStepWork } from "./stepWorkRunner"

class ManualWorker {
  onmessage: ((event: MessageEvent<ArrayBuffer>) => void) | null = null
  onerror: ((event: ErrorEvent) => void) | null = null
  onmessageerror: ((event: MessageEvent) => void) | null = null
  jobs: StepWorkJob[] = []
  packets: ArrayBuffer[] = []
  transfers: Transferable[][] = []
  identities: ReturnType<typeof inspectBinaryMessage>["header"][] = []
  receiver = new BatchPatchReceiver()
  stream: BatchResultStream | null = null
  terminated = false

  postMessage(packet: ArrayBuffer, transfer: Transferable[]) {
    this.packets.push(packet)
    this.transfers.push(transfer)
    const message = decodeBinaryMessage(packet)
    if (
      message.kind === "commands" &&
      message.records[0]?.kind === "continue"
    ) {
      this.emit(message.run)
      return
    }
    const { patch, operation } = this.receiver.accept(packet)
    const id = message.job
    if (id === null) throw new Error("Missing job")
    if (operation.step === undefined) throw new Error("Missing step")
    this.jobs.push(
      operation.kind === "export"
        ? {
            id,
            kind: "midi",
            patch,
            step: operation.step,
            options: operation.options,
          }
        : {
            id,
            kind: operation.mode === "events" ? "events" : "preview",
            patch,
            step: operation.step,
            accentAmount: operation.accentAmount ?? 20,
          },
    )
    this.identities.push(inspectBinaryMessage(packet).header)
  }
  emit(run: number) {
    if (!this.stream) throw new Error("Missing stream")
    const next = this.stream.next(run)
    this.onmessage?.({ data: next.buffer } as MessageEvent<ArrayBuffer>)
  }
  terminate() {
    this.terminated = true
  }
  // answers the job it was sent last with an error record
  err(code: BinaryErrorCode, message: string) {
    this.jobs.shift()
    const identity = this.identities.shift()
    if (!identity) throw new Error("Missing identity")
    const { kind: _kind, count: _count, byteLength: _bytes, ...rest } = identity
    this.onmessage?.({
      data: encodeBinaryMessage({
        ...rest,
        kind: "error",
        records: [{ kind: "error", code, message, record: null }],
      }),
    } as MessageEvent<ArrayBuffer>)
  }
  finish() {
    const job = this.jobs.shift()
    if (job === undefined) throw new Error("No worker job")
    const result = runStepWork(job)
    const identity = this.identities.shift()
    if (!identity) throw new Error("Missing identity")
    this.stream = new BatchResultStream(
      identity,
      stepResultRecords(result),
      result.kind === "preview" ? result.preview.voiceDots : [0, 0, 0, 0],
      0,
    )
    this.emit(0)
  }
}

describe("StepWork", () => {
  it("transfers binary requests and avoids resending an unchanged admitted patch", () => {
    const { worker, work } = setup()
    const patch = setStepNotes(createDefaultPatch(), 0, [60])
    work.requestPreview(patch, 0, 20)
    expect(worker.packets[0]).toBeInstanceOf(ArrayBuffer)
    expect(worker.transfers[0]).toEqual([worker.packets[0]])
    const cold = worker.packets[0].byteLength
    worker.finish()
    work.requestPreview(patch, 1, 20)
    expect(worker.packets[1].byteLength).toBeLessThan(cold / 10)
    worker.finish()
    work.dispose()
  })
  const setup = () => {
    const worker = new ManualWorker()
    return { worker, work: new StepWork(() => worker as unknown as Worker) }
  }

  it("does not serialize the resident patch again inside a MIDI drag request", async () => {
    const { worker, work } = setup()
    const patch = setStepNotes(createDefaultPatch(), 0, [60])
    const options = {
      voices: [0] as const,
      ccs: [],
      layout: "combined" as const,
      passes: 1,
    }
    const first = work.prepareMidi(patch, 0, options)
    const cold = worker.packets[0].byteLength
    const initial = decodeBinaryMessage(worker.packets[0])
    expect(
      Object.hasOwn(initial.records[initial.records.length - 1], "patch"),
    ).toBe(false)
    worker.finish()
    await first
    const second = work.prepareMidi(patch, 1, options)
    const packet = worker.packets[worker.packets.length - 1]
    expect(packet.byteLength).toBeLessThan(cold / 10)
    const warm = decodeBinaryMessage(packet)
    expect(warm.records).toHaveLength(1)
    expect(Object.hasOwn(warm.records[0], "patch")).toBe(false)
    worker.finish()
    await second
    work.dispose()
  })

  it("publishes matching notes and collisions with one revision through edits and worker failure", () => {
    const { worker, work } = setup()
    const patch = setVoice(setStepNotes(createDefaultPatch(), 0, [60]), 1, {
      enabled: true,
    })
    work.requestPreview(patch, 0, 20)
    worker.finish()
    const first = work.readPreview(patch, 0, 20)
    expect(first.collisions).toEqual(noteCollisions(first.notes))
    expect(first.collisions.length).toBeGreaterThan(0)
    expect(first.revision).toBe(1)
    const edited = setVoice(patch, 1, { transposeAmt: 12 })
    work.requestPreview(edited, 0, 20)
    expect(work.readPreview(edited, 0, 20)).toBe(first)
    worker.finish()
    const next = work.readPreview(edited, 0, 20)
    expect(next.revision).toBe(2)
    expect(next.collisions).toEqual([])
    expect(next.collisions).toEqual(noteCollisions(next.notes))
    work.requestPreview(patch, 1, 20)
    worker.onerror?.({ preventDefault() {} } as ErrorEvent)
    expect(work.readPreview(edited, 0, 20)).toBe(next)
    expect(work.readPreview(patch, 2, 20).collisions).toEqual([])
  })

  it("keeps the last picture when a worker reply carries the wrong preview revision", () => {
    const { worker, work } = setup()
    const patch = setStepNotes(createDefaultPatch(), 0, [60])
    work.requestPreview(patch, 0, 20)
    worker.finish()
    const first = work.readPreview(patch, 0, 20)
    const edited = setVoice(patch, 0, { velocity: 100 })
    work.requestPreview(edited, 0, 20)
    const result = runStepWork(worker.jobs[0])
    if (result.kind !== "preview") throw new Error("Expected a preview")
    const identity = { ...worker.identities[0], revision: first.revision ?? 0 }
    const stream = new BatchResultStream(
      identity,
      stepResultRecords(result),
      result.preview.voiceDots,
      0,
    )
    worker.onmessage?.({
      data: stream.next(0).buffer,
    } as unknown as MessageEvent<ArrayBuffer>)
    expect(work.readPreview(edited, 0, 20)).toBe(first)
    expect(worker.terminated).toBe(true)
  })

  it("keeps render-time reads cheap, deduplicates consumers, and publishes only current results", () => {
    const { worker, work } = setup()
    const patch = setStepNotes(createDefaultPatch(), 0, [60])
    const empty = work.readPreview(patch, 0, 20)
    expect(empty.notes).toEqual([])
    expect(worker.jobs).toHaveLength(0)

    work.requestPreview(patch, 0, 20)
    work.requestPreview(patch, 0, 20)
    work.requestPreview(setSequencer(patch, { name: "Renamed" }), 0, 20)
    expect(worker.jobs).toHaveLength(1)

    // A burst while the first job is running keeps only the latest edit.
    const next = setVoice(patch, 0, { velocity: 90 })
    const latest = setVoice(next, 0, { velocity: 100 })
    work.requestPreview(next, 0, 20)
    work.requestPreview(latest, 0, 20)
    worker.finish()
    expect(worker.jobs).toHaveLength(1)
    expect(worker.jobs[0].patch).toEqual(latest)
    expect(work.readPreview(latest, 0, 20).notes[0]?.velocity).toBe(64)
    worker.finish()
    expect(work.readPreview(latest, 0, 20).notes[0]?.velocity).toBe(100)
    expect(work.made).toBe(2)
  })

  it("never_shows_a_spare_previews_switched_on_voices_as_the_steps_last_picture", () => {
    const { worker, work } = setup()
    // voices 2 to 4 disabled, with their dots on, as a new patch has them
    const patch = setStepNotes(createDefaultPatch(), 0, [60])
    work.requestPreview(patch, 0, 20)
    worker.finish()
    const own = work.readPreview(patch, 0, 20)
    const switchedOn = {
      ...patch,
      voices: patch.voices.map((voice) => ({ ...voice, enabled: true })),
    }
    work.requestSparePreview(switchedOn, 0, 20)
    worker.finish()
    expect(work.findPreview(switchedOn, 0, 20)?.notes.length).toBeGreaterThan(
      own.notes.length,
    )
    // an edit not previewed yet, a velocity dragged, say, keeps the step's
    // own last picture: not the spare's, whose disabled voices would sound
    expect(work.readPreview(setVoice(patch, 0, { velocity: 100 }), 0, 20)).toBe(
      own,
    )
  })

  it("supersedes queued auditions and does not hand a late result to a newer request", async () => {
    const { worker, work } = setup()
    const patch = setStepNotes(createDefaultPatch(), 0, [60])
    const first = work.prepareEvents(patch, 0, 20)
    const second = work.prepareEvents(patch, 1, 20)
    expect(await first).toBeNull()
    worker.finish()
    expect(worker.jobs).toHaveLength(1)
    worker.finish()
    expect((await second)?.some((event) => event.type === "noteOn")).toBe(false)
  })

  it("prepares current MIDI bytes and releases work on disposal", async () => {
    const { worker, work } = setup()
    const patch = setStepNotes(createDefaultPatch(), 0, [60])
    const options = {
      voices: [0] as const,
      ccs: [],
      layout: "perVoice" as const,
      passes: 1,
      seed: 7,
      accentAmount: 20,
    }
    const file = work.prepareMidi(patch, 0, options)
    worker.finish()
    expect(await file).toEqual(exportStepMidi(patch, 0, options))
    const pending = work.prepareMidi(patch, 0, options)
    work.dispose()
    expect(await pending).toBeNull()
    expect(worker.terminated).toBe(true)
    worker.finish()
    expect(work.snapshot()).toBe(0)
  })

  it("step_work_keeps_last_worker_error_reason", () => {
    const { worker, work } = setup()
    const patch = setStepNotes(createDefaultPatch(), 0, [60])
    work.requestPreview(patch, 0, 20)
    expect(work.error).toBeNull()
    worker.err(
      "revision",
      "Batch patch revision mismatch; cold resync required",
    )
    expect(work.error).toBe(
      "Batch patch revision mismatch; cold resync required",
    )
    // a protocol error ends the worker and arms the backoff
    expect(worker.terminated).toBe(true)
    expect(work.readPreview(patch, 0, 20).status).toBe("unavailable")
  })

  it("compute_error_marks_the_step_unavailable_without_restarting_worker", () => {
    const { worker, work } = setup()
    const patch = setStepNotes(createDefaultPatch(), 0, [60])
    work.requestPreview(patch, 0, 20)
    worker.err("engine", "Engine exploded")
    expect(work.error).toBe("Engine exploded")
    expect(worker.terminated).toBe(false)
    expect(work.readPreview(patch, 0, 20).status).toBe("unavailable")
    // the same worker serves the next step, and the failed one is not re-asked
    work.requestPreview(patch, 0, 20)
    work.requestPreview(patch, 1, 20)
    expect(worker.jobs.map((job) => job.step)).toEqual([1])
    worker.finish()
    expect(work.readPreview(patch, 1, 20).status).toBeUndefined()
    work.dispose()
  })

  it("keeps worker failure away from the UI thread", async () => {
    const { worker, work } = setup()
    const patch = setStepNotes(createDefaultPatch(), 0, [60])
    work.requestPreview(patch, 0, 20)
    const pending = work.prepareEvents(patch, 0, 20)
    worker.onerror?.({ preventDefault() {} } as ErrorEvent)
    expect(await pending).toBeNull()
    expect(worker.terminated).toBe(true)
    expect(work.readPreview(patch, 0, 20).status).toBe("unavailable")
    expect(work.made).toBe(0)
  })
})

it("restarts failed optional step work on a later request without reviving stale replies", () => {
  let now = 0
  const clock = vi.spyOn(performance, "now").mockImplementation(() => now)
  const workers: ManualWorker[] = []
  const work = new StepWork(() => {
    const worker = new ManualWorker()
    workers.push(worker)
    return worker as unknown as Worker
  })
  const patch = setStepNotes(createDefaultPatch(), 0, [60])
  try {
    work.requestPreview(patch, 0, 20)
    workers[0].onerror?.({ preventDefault() {} } as ErrorEvent)
    now = 249
    work.requestPreview(patch, 0, 20)
    expect(workers).toHaveLength(1)
    now = 250
    work.requestPreview(patch, 0, 20)
    expect(workers).toHaveLength(2)
    workers[0].finish()
    expect(work.made).toBe(0)
    workers[1].finish()
    expect(work.readPreview(patch, 0, 20).notes).not.toEqual([])
  } finally {
    work.dispose()
    clock.mockRestore()
  }
})
