import { afterEach, describe, expect, it, vi } from "vitest"
import type { AudioRenderRequest } from "../audio/audioExport"
import { LocalizedError } from "../localize/messages"
import { workerAudioRenderer } from "./AudioRenderer"

// A stand-in for the render worker that the test speaks for.
class FakeWorker {
  static last: FakeWorker
  onmessage: ((event: MessageEvent) => void) | null = null
  onerror: ((event: ErrorEvent) => void) | null = null
  postMessage = vi.fn()
  terminate = vi.fn()
  constructor() {
    FakeWorker.last = this
  }
}

afterEach(() => vi.unstubAllGlobals())

describe("a render the worker can't hold in a WAV file", () => {
  it("says so in the page's language, not the worker's English", async () => {
    vi.stubGlobal("Worker", FakeWorker)
    const job = workerAudioRenderer(
      {} as AudioRenderRequest,
      () => {},
      async () => {},
    )
    FakeWorker.last.onmessage?.({
      data: { type: "error", message: "too long", wavTooLong: true },
    } as MessageEvent)
    const error = await job.result.catch((e: unknown) => e)
    expect(error).toBeInstanceOf(LocalizedError)
    expect((error as LocalizedError).key).toBe("sequencer-wav-too-long")
  })
})
