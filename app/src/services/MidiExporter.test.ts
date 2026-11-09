import {
  decodeBinaryMessage,
  encodeBinaryMessage,
  exportMidi,
  exportStepMidi,
  sequenceCCs,
} from "@midiseq/core"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { playbackFixture, SEED } from "../performance/fixtures"
import { BatchPatchReceiver } from "./BatchTransport"
import { BatchWorkerEndpoint } from "./BatchWorkerEndpoint"
import { FileService, FileStream } from "./FileService"
import { MidiExportCancelled, MidiExporter } from "./MidiExporter"
import {
  type MidiExportRequest,
  type MidiExportWireReply,
  wrapMidiExportReply,
} from "./midiExportProtocol"
import { runMidiExport } from "./midiExportRunner"

const originalClone = globalThis.structuredClone
const browserRealm = (value: unknown): unknown =>
  Array.isArray(value)
    ? Array.from(value, browserRealm)
    : value !== null &&
        typeof value === "object" &&
        Object.prototype.toString.call(value) === "[object Object]"
      ? Object.fromEntries(
          Object.entries(value).map(([key, each]) => [key, browserRealm(each)]),
        )
      : value
beforeEach(() =>
  vi.stubGlobal(
    "structuredClone",
    (value: unknown, options?: StructuredSerializeOptions) =>
      browserRealm(originalClone(value, options)),
  ),
)
afterEach(() => vi.unstubAllGlobals())

const request = (): MidiExportRequest => {
  const patch = playbackFixture("fast", 32)
  return {
    patch,
    options: {
      voices: [0, 2],
      ccs: sequenceCCs(patch),
      layout: "perVoice",
      modulationCCs: false,
      passes: 2,
      seed: SEED,
      accentAmount: 13,
    },
  }
}
const deferred = <T>() => {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}
const setup = () => {
  const jobs: MidiExportRequest[] = []
  const packets: ArrayBuffer[] = []
  const receiver = new BatchPatchReceiver()
  let dispatch = deferred<void>()
  const waitForDispatch = async () => {
    await dispatch.promise
    dispatch = deferred<void>()
  }
  const worker = {
    onmessage: null as
      | ((event: MessageEvent<MidiExportWireReply>) => void)
      | null,
    onerror: null as ((event: ErrorEvent) => void) | null,
    onmessageerror: null as (() => void) | null,
    postMessage: vi.fn((packet: ArrayBuffer) => {
      packets.push(packet)
      dispatch.resolve()
      const { patch, operation } = receiver.accept(packet)
      if (operation.kind !== "export") throw new Error("Expected export")
      jobs.push({
        patch,
        options: operation.options,
        ...(operation.step !== undefined ? { step: operation.step } : {}),
      })
    }),
    terminate: vi.fn(),
  }
  const exporter = new MidiExporter(() => worker as unknown as Worker)
  const stream: FileStream = {
    write: vi.fn(async () => {}),
    close: vi.fn(async () => "kept.mid"),
    abort: vi.fn(async () => {}),
  }
  const fileService = new FileService({})
  const pick = vi
    .spyOn(fileService, "streamCopyLater")
    .mockResolvedValue(stream)
  const reply = () => {
    const sent = packets.at(-1)
    const job = jobs.at(-1)
    if (!sent || !job) throw new Error("Missing export job")
    const identity = decodeBinaryMessage(sent)
    const result = runMidiExport(job)
    const packet = encodeBinaryMessage(
      result.kind === "done"
        ? {
            ...identity,
            kind: "results",
            records: [
              {
                kind: "previewStatus",
                done: true,
                voiceDots: [0, 0, 0, 0],
                ms: 0,
              },
            ],
          }
        : {
            ...identity,
            kind: "error",
            records: [
              {
                kind: "error",
                code: "internal",
                message: result.message,
                record: null,
              },
            ],
          },
    )
    worker.onmessage?.({
      data: {
        packet,
        ...(result.kind === "done" ? { buffer: result.buffer } : {}),
      },
    } as MessageEvent<MidiExportWireReply>)
  }
  return {
    exporter,
    worker,
    stream,
    fileService,
    pick,
    jobs,
    packets,
    reply,
    waitForDispatch,
  }
}

describe("menu MIDI export worker", () => {
  it("transfers binary export requests and reuses its idle worker until disposal", async () => {
    const s = setup()
    for (let i = 0; i < 2; i++) {
      const saved = s.exporter.save(s.fileService, "song.mid", request())
      await s.waitForDispatch()
      expect(s.packets[i]).toBeInstanceOf(ArrayBuffer)
      expect(s.worker.postMessage.mock.calls[i][0]).toBe(s.packets[i])
      s.reply()
      expect(await saved).toBe("kept.mid")
      expect(s.worker.terminate).not.toHaveBeenCalled()
    }
    s.exporter.dispose()
    expect(s.worker.terminate).toHaveBeenCalledOnce()
  })

  it("evicts a finished MIDI worker at the idle deadline", async () => {
    vi.useFakeTimers()
    try {
      const s = setup()
      const saved = s.exporter.save(s.fileService, "song.mid", request())
      await s.waitForDispatch()
      s.reply()
      await saved
      await vi.advanceTimersByTimeAsync(29_999)
      expect(s.worker.terminate).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(1)
      expect(s.worker.terminate).toHaveBeenCalledOnce()
      s.exporter.dispose()
    } finally {
      vi.useRealTimers()
    }
  })

  it("preserves seeded sequence and step bytes across layouts and modulation selection", () => {
    for (const layout of ["perVoice", "combined"] as const) {
      for (const modulationCCs of [false, true]) {
        for (const step of [undefined, 0] as const) {
          const job = request()
          job.options = { ...job.options, layout, modulationCCs }
          job.step = step
          const result = runMidiExport(job)
          expect(result.kind).toBe("done")
          if (result.kind !== "done") throw new Error(result.message)
          const bytes =
            step === undefined
              ? exportMidi(job.patch, job.options)
              : exportStepMidi(job.patch, step, job.options)
          expect(new Uint8Array(result.buffer)).toEqual(bytes)
          const cloned = structuredClone(result, { transfer: [result.buffer] })
          expect(result.buffer.byteLength).toBe(0)
          expect(new Uint8Array(cloned.buffer)).toEqual(bytes)
        }
      }
    }
  })

  it("snapshots patch and settings while acquiring the picker before worker dispatch", async () => {
    const s = setup()
    const picker = deferred<FileStream>()
    s.pick.mockReturnValue(picker.promise)
    const job = request()
    const original = structuredClone(job)
    const saved = s.exporter.save(s.fileService, "start.mid", job)
    expect(s.pick).toHaveBeenCalledOnce()
    expect(s.jobs).toHaveLength(0)
    job.patch.name = "changed while choosing"
    job.options.passes = 99
    picker.resolve(s.stream)
    await s.waitForDispatch()
    expect(s.jobs[0]).toEqual(original)
    s.reply()
    expect(await saved).toBe("kept.mid")
  })

  it("cancels active rendering without writing stale worker bytes", async () => {
    const s = setup()
    const saved = s.exporter.save(s.fileService, "song.mid", request())
    const rejected = expect(saved).rejects.toBeInstanceOf(MidiExportCancelled)
    await s.waitForDispatch()
    s.exporter.cancel()
    s.reply()
    await rejected
    expect(s.worker.terminate).toHaveBeenCalled()
    expect(s.stream.abort).toHaveBeenCalledOnce()
    expect(s.stream.write).not.toHaveBeenCalled()
    expect(s.exporter.snapshot()).toBeNull()
  })

  it("disposes while a picker is pending and aborts its late destination", async () => {
    const s = setup()
    const picker = deferred<FileStream>()
    s.pick.mockReturnValue(picker.promise)
    const saved = s.exporter.save(s.fileService, "song.mid", request())
    const rejected = expect(saved).rejects.toBeInstanceOf(MidiExportCancelled)
    s.exporter.dispose()
    await rejected
    picker.resolve(s.stream)
    await Promise.resolve()
    expect(s.stream.abort).toHaveBeenCalledOnce()
    expect(s.jobs).toHaveLength(0)
    await expect(
      s.exporter.save(s.fileService, "again.mid", request()),
    ).rejects.toBeInstanceOf(MidiExportCancelled)
  })

  it("aborts a picked destination after a snapshot failure instead of leaking it", async () => {
    const s = setup()
    const job = request()
    Object.assign(job, { uncloneable: () => {} })
    await expect(
      s.exporter.save(s.fileService, "song.mid", job),
    ).rejects.toThrow()
    expect(s.stream.abort).toHaveBeenCalledOnce()
  })

  it("downloads transferred bytes only after asynchronous rendering with no native picker", async () => {
    const s = setup()
    const files = new FileService({})
    const url = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:midi")
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {})
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {})
    const saved = s.exporter.save(files, "download.mid", request())
    await s.waitForDispatch()
    expect(click).not.toHaveBeenCalled()
    s.reply()
    expect(await saved).toBe("download.mid")
    expect(click).toHaveBeenCalledOnce()
    const blob = url.mock.calls[0][0] as Blob
    expect(blob.type).toBe("audio/midi")
    expect(blob.size).toBeGreaterThan(20)
    vi.restoreAllMocks()
  })

  it("settles dismissed pickers quietly without starting a worker", async () => {
    const s = setup()
    s.pick.mockResolvedValue(null)
    expect(
      await s.exporter.save(s.fileService, "dismissed.mid", request()),
    ).toBeNull()
    expect(s.worker.postMessage).not.toHaveBeenCalled()
    expect(s.exporter.snapshot()).toBeNull()
  })

  it("rejects malformed success replies instead of saving an empty MIDI file", async () => {
    const s = setup()
    const saved = s.exporter.save(s.fileService, "song.mid", request())
    const rejected = expect(saved).rejects.toThrow("Invalid MIDI export reply")
    await s.waitForDispatch()
    s.worker.onmessage?.({
      data: { kind: "done" },
    } as unknown as MessageEvent<MidiExportWireReply>)
    await rejected
    expect(s.stream.write).not.toHaveBeenCalled()
    expect(s.stream.abort).toHaveBeenCalledOnce()
  })

  it("settles cancellation while the native writable is still opening", async () => {
    const s = setup()
    const opening = deferred<void>()
    const opened = deferred<FileSystemWritableFileStream>()
    const aborted = deferred<void>()
    const handle = {
      name: "song.mid",
      createWritable() {
        opening.resolve()
        return opened.promise
      },
    } as FileSystemFileHandle
    const files = new FileService({ showSaveFilePicker: async () => handle })
    const saved = s.exporter.save(files, handle.name, request())
    await s.waitForDispatch()
    s.reply()
    await opening.promise
    s.exporter.cancel()
    try {
      await expect(saved).rejects.toBeInstanceOf(MidiExportCancelled)
    } finally {
      opened.resolve({
        write: vi.fn().mockResolvedValue(undefined),
        abort: () => {
          aborted.resolve()
          return Promise.resolve()
        },
      } as unknown as FileSystemWritableFileStream)
    }
    await aborted.promise
  })

  it("settles cancellation during failed-export cleanup instead of waiting for abort", async () => {
    const s = setup()
    const abortStarted = deferred<void>()
    const cleaned = deferred<void>()
    vi.mocked(s.stream.write).mockRejectedValue(new Error("write failed"))
    vi.mocked(s.stream.abort).mockImplementation(() => {
      abortStarted.resolve()
      return cleaned.promise
    })
    const saved = s.exporter.save(s.fileService, "song.mid", request())
    await s.waitForDispatch()
    s.reply()
    await abortStarted.promise
    s.exporter.cancel()
    try {
      await expect(saved).rejects.toBeInstanceOf(MidiExportCancelled)
    } finally {
      cleaned.resolve()
    }
  })

  it("preserves the worker render error message and aborts without saving MIDI bytes", async () => {
    const s = setup()
    const saved = s.exporter.save(s.fileService, "song.mid", request())
    const rejected = expect(saved).rejects.toThrow("render failure")
    await s.waitForDispatch()
    const endpoint = new BatchWorkerEndpoint(
      async () => {
        throw new Error("render failure")
      },
      (data) =>
        s.worker.onmessage?.({ data } as MessageEvent<MidiExportWireReply>),
      { wrap: wrapMidiExportReply },
    )
    await endpoint.receive(s.packets[0])
    await rejected
    expect(s.stream.abort).toHaveBeenCalledOnce()
    expect(s.stream.write).not.toHaveBeenCalled()
    expect(s.stream.close).not.toHaveBeenCalled()
    expect(s.worker.terminate).toHaveBeenCalledOnce()
    expect(s.exporter.snapshot()).toBeNull()
  })

  it.each([
    "runtime",
    "message",
    "post",
    "start",
    "write",
  ] as const)("settles %s failures and aborts without a synchronous fallback", async (failure) => {
    const s = setup()
    if (failure === "start")
      s.exporter = new MidiExporter(() => {
        throw new Error("start failure")
      })
    if (failure === "post")
      s.worker.postMessage.mockImplementation(() => {
        throw new Error("post failure")
      })
    if (failure === "write")
      vi.mocked(s.stream.write).mockRejectedValue(new Error("write failure"))
    const saved = s.exporter.save(s.fileService, "song.mid", request())
    const rejected = expect(saved).rejects.toThrow()
    if (failure !== "start" && failure !== "post") await s.waitForDispatch()
    if (failure === "runtime")
      s.worker.onerror?.({
        preventDefault() {},
        message: "runtime failure",
      } as ErrorEvent)
    if (failure === "message") s.worker.onmessageerror?.()
    if (failure === "write") s.reply()
    await rejected
    expect(s.stream.abort).toHaveBeenCalledOnce()
    expect(s.stream.close).not.toHaveBeenCalled()
    expect(s.exporter.snapshot()).toBeNull()
  })
})

it("does not cache a caller patch mutated while the MIDI destination was pending as already resident", async () => {
  const s = setup()
  const picker = deferred<FileStream>()
  s.pick.mockReturnValueOnce(picker.promise)
  const job = request()
  const initialVelocity = job.patch.voices[0].velocity
  const first = s.exporter.save(s.fileService, "first.mid", job)
  job.patch.voices[0].velocity = initialVelocity === 101 ? 102 : 101
  picker.resolve(s.stream)
  await s.waitForDispatch()
  expect(s.jobs[0].patch.voices[0].velocity).toBe(initialVelocity)
  s.reply()
  await first
  const next = s.exporter.save(s.fileService, "next.mid", job)
  await s.waitForDispatch()
  try {
    expect(s.jobs[1].patch.voices[0].velocity).toBe(
      job.patch.voices[0].velocity,
    )
    s.reply()
    await next
    job.patch.steps[0].notes[0] = 72
    job.patch.steps[0].envelopes[0].points[0].value = 99
    const nested = s.exporter.save(s.fileService, "nested.mid", job)
    await s.waitForDispatch()
    expect(s.jobs[2].patch.steps[0].notes[0]).toBe(72)
    expect(s.jobs[2].patch.steps[0].envelopes[0].points[0].value).toBe(99)
    s.reply()
    await nested
    const warm = s.exporter.save(s.fileService, "warm.mid", job)
    await s.waitForDispatch()
    expect(decodeBinaryMessage(s.packets[3]).records).toHaveLength(1)
    s.reply()
    await warm
  } finally {
    s.exporter.cancel()
    await next.catch(() => {})
    s.exporter.dispose()
  }
})
