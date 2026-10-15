import { createDefaultPatch } from "@midiseq/core"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { AudioRenderRequest } from "../audio/audioExport"
import { LocalizedError } from "../localize/messages"
import { createWorkerAudioRenderer, workerAudioRenderer } from "./AudioRenderer"
import { BatchPatchReceiver } from "./batchTransport"

class FakeWorker {
  static last: FakeWorker
  onmessage: ((event: MessageEvent) => void) | null = null
  onerror: ((event: ErrorEvent) => void) | null = null
  onmessageerror: (() => void) | null = null
  postMessage = vi.fn()
  terminate = vi.fn()
  constructor() {
    FakeWorker.last = this
  }
  reply(type: string, rest = {}, job = this.postMessage.mock.calls[0][0].job) {
    this.onmessage?.({ data: { type, job, ...rest } } as MessageEvent)
  }
}
const request = (): AudioRenderRequest => ({
  patch: createDefaultPatch(),
  soundFont: new ArrayBuffer(8),
  settings: {
    format: "wav",
    sampleRate: 44100,
    channels: 2,
    wavBitDepth: 16,
    mp3Bitrate: 128,
    passes: 1,
    tail: 0,
    normalize: true,
  },
  seed: 17,
  accentAmount: 20,
  modulationCCs: true,
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe("audio worker ownership", () => {
  it("transfers a binary sequencing packet and the original SoundFont buffer", async () => {
    vi.stubGlobal("Worker", FakeWorker)
    const input = request()
    const job = workerAudioRenderer(
      input,
      () => {},
      async () => {},
    )
    const worker = FakeWorker.last
    const [sent, options] = worker.postMessage.mock.calls[0]
    expect(sent.packet).toBeInstanceOf(ArrayBuffer)
    expect(sent.request).not.toHaveProperty("patch")
    expect(options.transfer).toEqual([sent.packet, input.soundFont])
    job.cancel()
    await expect(job.result).rejects.toThrow(/cancelled/)
  })
  it("says an oversized WAV failure in the page's language", async () => {
    vi.stubGlobal("Worker", FakeWorker)
    const job = workerAudioRenderer(
      request(),
      () => {},
      async () => {},
    )
    FakeWorker.last.reply("error", { message: "too long", wavTooLong: true })
    const error = await job.result.catch((e: unknown) => e)
    expect(error).toBeInstanceOf(LocalizedError)
    expect((error as LocalizedError).key).toBe("sequencer-wav-too-long")
  })
  it("waits for ordered writes, rejects stale jobs, reuses only finished owners and evicts idle workers", async () => {
    vi.useFakeTimers()
    const workers: FakeWorker[] = []
    const owner = createWorkerAudioRenderer(() => {
      const w = new FakeWorker()
      workers.push(w)
      return w as unknown as Worker
    })
    let finish!: () => void
    const write = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        }),
    )
    const first = owner.render(request(), () => {}, write)
    const worker = workers[0]
    const id = worker.postMessage.mock.calls[0][0].job
    worker.reply("piece", { bytes: new Uint8Array([1]) })
    worker.reply("done")
    await Promise.resolve()
    expect(write).toHaveBeenCalledOnce()
    expect(worker.postMessage).toHaveBeenCalledOnce()
    finish()
    await first.result
    expect(worker.postMessage.mock.calls[1][0]).toEqual({
      type: "written",
      job: id,
    })
    expect(worker.terminate).not.toHaveBeenCalled()
    const next = owner.render(
      request(),
      () => {},
      async () => {},
    )
    expect(workers).toHaveLength(1)
    const nextId = worker.postMessage.mock.calls[2][0].job
    worker.reply("error", { message: "stale failure" }, id)
    worker.reply("done", {}, nextId)
    await next.result
    vi.advanceTimersByTime(30_000)
    expect(worker.terminate).toHaveBeenCalledOnce()
    owner.dispose()
  })
  it("bounds simultaneous owners, terminates cancellation and rejects unreadable or excessive pieces", async () => {
    const workers: FakeWorker[] = []
    const owner = createWorkerAudioRenderer(() => {
      const w = new FakeWorker()
      workers.push(w)
      return w as unknown as Worker
    })
    const a = owner.render(
      request(),
      () => {},
      async () => {},
    )
    const b = owner.render(
      request(),
      () => {},
      async () => {},
    )
    const c = owner.render(
      request(),
      () => {},
      async () => {},
    )
    await expect(c.result).rejects.toThrow(/busy/)
    a.cancel()
    await expect(a.result).rejects.toThrow(/cancelled/)
    workers[1].onmessageerror?.()
    await expect(b.result).rejects.toThrow(/could not be read/)
    expect(workers.every((w) => w.terminate.mock.calls.length === 1)).toBe(true)
    const d = owner.render(
      request(),
      () => {},
      async () => new Promise(() => {}),
    )
    for (let i = 0; i < 5; i++)
      workers[2].reply("piece", { bytes: new Uint8Array([i]) })
    await expect(d.result).rejects.toThrow(/piece/)
    owner.dispose()
  })
})

it("evicts an idle audio owner after a worker error before accepting another render", async () => {
  const workers: FakeWorker[] = []
  const owner = createWorkerAudioRenderer(() => {
    const worker = new FakeWorker()
    workers.push(worker)
    return worker as unknown as Worker
  })
  try {
    const first = owner.render(
      request(),
      () => {},
      async () => {},
    )
    workers[0].reply("done")
    await first.result
    workers[0].onerror?.({
      preventDefault() {},
      message: "idle worker failed",
    } as ErrorEvent)
    expect(workers[0].terminate).toHaveBeenCalledOnce()
    const next = owner.render(
      request(),
      () => {},
      async () => {},
    )
    expect(workers).toHaveLength(2)
    workers[1].reply("piece", { bytes: new Uint8Array([7]) })
    workers[1].reply("done")
    await next.result
    expect(workers[1].postMessage.mock.calls[1][0].type).toBe("written")
  } finally {
    owner.dispose()
  }
})

it("does not reuse stale audio patches after a caller mutates the same request between completed jobs", async () => {
  const workers: FakeWorker[] = []
  const owner = createWorkerAudioRenderer(() => {
    const worker = new FakeWorker()
    workers.push(worker)
    return worker as unknown as Worker
  })
  const input = request()
  const receiver = new BatchPatchReceiver()
  try {
    const first = owner.render(
      input,
      () => {},
      async () => {},
    )
    receiver.accept(workers[0].postMessage.mock.calls[0][0].packet)
    workers[0].reply("done")
    await first.result
    input.patch.voices[0].velocity = 101
    const second = owner.render(
      input,
      () => {},
      async () => {},
    )
    const stopped = second.result.catch(() => {})
    try {
      expect(workers).toHaveLength(1)
      expect(
        receiver.accept(workers[0].postMessage.mock.calls[1][0].packet).patch
          .voices[0].velocity,
      ).toBe(101)
    } finally {
      second.cancel()
      await stopped
    }
  } finally {
    owner.dispose()
  }
})
