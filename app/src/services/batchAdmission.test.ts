import {
  createDefaultPatch,
  Engine,
  type EngineSnapshot,
  inspectBinaryMessage,
} from "@midiseq/core"
import { afterEach, expect, it, vi } from "vitest"
import { createWorkerAudioRenderer } from "./AudioRenderer"
import { MidiExporter } from "./MidiExporter"
import { createWorkerRoundPreviewer } from "./RoundPreviewer"
import { StepWork } from "./StepWork"

vi.mock("@midiseq/core", async (original) => {
  const actual = await original<typeof import("@midiseq/core")>()
  return { ...actual, inspectBinaryMessage: vi.fn(actual.inspectBinaryMessage) }
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it("does not walk a freshly encoded cold patch again on main just to recover request identity", async () => {
  const workers: {
    postMessage: ReturnType<typeof vi.fn>
    terminate: ReturnType<typeof vi.fn>
  }[] = []
  class Worker {
    postMessage = vi.fn()
    terminate = vi.fn()
    constructor() {
      workers.push(this)
    }
  }
  vi.stubGlobal("Worker", Worker)
  const patch = createDefaultPatch()
  patch.steps[0].envelopes = [
    {
      id: 1,
      cc: 74,
      channel: 1,
      points: Array.from({ length: 256 }, (_, i) => ({
        time: i / 255,
        value: i % 128,
      })),
    },
  ]
  const work = new StepWork()
  const plain = (value: unknown): unknown =>
    Array.isArray(value)
      ? Array.from(value, plain)
      : value !== null && typeof value === "object"
        ? Object.fromEntries(
            Object.entries(value).map(([key, each]) => [key, plain(each)]),
          )
        : value
  const round = createWorkerRoundPreviewer({
    next: () => ({
      id: 1,
      revision: 7,
      patch,
      from: plain(new Engine(patch).snapshot()) as EngineSnapshot,
      accentAmount: 20,
    }),
    played() {},
    lost() {},
  })
  const midi = new MidiExporter()
  const audio = createWorkerAudioRenderer()
  const destination = {
    write: vi.fn(async () => {}),
    close: vi.fn(async () => "file.mid"),
    abort: vi.fn(async () => {}),
  }
  const file = { streamCopyLater: async () => destination }
  work.requestPreview(patch, 0, 20)
  round.wake()
  const saved = midi
    .save(file as never, "file.mid", {
      patch,
      options: { voices: [], ccs: [], layout: "combined", passes: 1 },
    })
    .catch(() => {})
  const sound = audio.render(
    {
      patch,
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
    },
    () => {},
    async () => {},
  )
  const stopped = sound.result.catch(() => {})
  await Promise.resolve()
  await Promise.resolve()
  try {
    expect(workers).toHaveLength(4)
    expect(
      workers.map((worker) => worker.postMessage.mock.calls.length),
    ).toEqual([1, 1, 1, 1])
    expect(inspectBinaryMessage).not.toHaveBeenCalled()
  } finally {
    work.dispose()
    round.dispose()
    midi.dispose()
    audio.dispose()
    await saved
    await stopped
  }
})
