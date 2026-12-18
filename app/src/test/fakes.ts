import { decodeBinaryMessage, encodeBinaryMessage } from "@midiseq/core"
import {
  BatchPatchReceiver,
  BatchResultStream,
} from "../services/BatchTransport"
import { stepResultRecords } from "../services/batchResultRecords"
import { FileService } from "../services/FileService"
import { MIDISink } from "../services/MIDISink"
import { MidiExporter } from "../services/MidiExporter"
import { MidiImportSession } from "../services/MidiImportSession"
import type { MidiExportWireReply } from "../services/midiExportProtocol"
import { runMidiExport } from "../services/midiExportRunner"
import type {
  MidiImportReply,
  MidiImportRequest,
} from "../services/midiImportProtocol"
import { createMidiImportRunner } from "../services/midiImportRunner"
import {
  CreateRoundPreviewer,
  playJob,
  RoundJob,
  RoundQueue,
} from "../services/RoundPreviewer"
import { StepWork, StepWorkJob } from "../services/StepWork"
import { runStepWork } from "../services/stepWorkRunner"
import { Ticker } from "../services/Ticker"

/**
 * Complete worker requests in UI tests that inspect settled views.
 *
 * A real worker's reply is always asynchronous, and a synchronous one
 * re-enters the sender before the posting code has finished (#372), so
 * `StepWork` commits before it posts. Pass `queueMicrotask` as `schedule`
 * to deliver as a worker would; the default stays synchronous because
 * `useStepPreview.test.tsx` and `Playhead.test.tsx` count results right
 * after each edit. TODO(#372): move those two files to the microtask
 * schedule and make it the default.
 */
export const immediateStepWork = (
  schedule: (run: () => void) => void = (run) => run(),
) =>
  new StepWork(() => {
    const receiver = new BatchPatchReceiver()
    let stream: BatchResultStream | null = null
    const worker = {
      onmessage: null as ((event: MessageEvent<ArrayBuffer>) => void) | null,
      onerror: null,
      onmessageerror: null,
      postMessage(packet: ArrayBuffer) {
        const message = decodeBinaryMessage(packet)
        if (message.kind !== "commands")
          throw new Error("Expected batch commands")
        if (message.records[0]?.kind !== "continue") {
          const { patch, operation, identity } = receiver.accept(packet)
          if (operation.step === undefined) throw new Error("Missing step")
          const job: StepWorkJob =
            operation.kind === "export"
              ? {
                  id: identity.job,
                  kind: "midi",
                  patch,
                  step: operation.step,
                  options: operation.options,
                }
              : {
                  id: identity.job,
                  kind: operation.mode === "events" ? "events" : "preview",
                  patch,
                  step: operation.step,
                  accentAmount: operation.accentAmount ?? 20,
                }
          const result = runStepWork(job)
          stream = new BatchResultStream(
            identity,
            stepResultRecords(result),
            result.kind === "preview" ? result.preview.voiceDots : [0, 0, 0, 0],
            0,
          )
        }
        if (!stream) throw new Error("Batch stream missing")
        const reply = stream.next(message.run).buffer
        schedule(() => {
          this.onmessage?.({ data: reply } as MessageEvent<ArrayBuffer>)
        })
      },
      terminate() {},
    }
    return worker as unknown as Worker
  })

export const immediateMidiExporter = (
  schedule: (run: () => void) => void = queueMicrotask,
) =>
  new MidiExporter(() => {
    const receiver = new BatchPatchReceiver()
    const worker = {
      onmessage: null as
        | ((event: MessageEvent<MidiExportWireReply>) => void)
        | null,
      onerror: null,
      onmessageerror: null,
      postMessage(packet: ArrayBuffer) {
        const { patch, operation, identity } = receiver.accept(packet)
        if (operation.kind !== "export") throw new Error("Expected export")
        schedule(() => {
          const result = runMidiExport({
            patch,
            options: operation.options,
            step: operation.step,
          })
          const reply = encodeBinaryMessage(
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
          this.onmessage?.({
            data: {
              packet: reply,
              ...(result.kind === "done" ? { buffer: result.buffer } : {}),
            },
          } as MessageEvent<MidiExportWireReply>)
        })
      },
      terminate() {},
    }
    return worker as unknown as Worker
  })

export interface SentMessage {
  data: number[]
  time: number | undefined
}

export class FakeSink implements MIDISink {
  readonly sent: SentMessage[] = []
  clearCount = 0

  send(data: number[], time?: number) {
    this.sent.push({ data, time })
  }

  clear() {
    this.clearCount++
  }

  // messages of one kind, by status nibble (0x90 note on, 0x80 off, 0xb0 cc)
  ofType(status: number): SentMessage[] {
    return this.sent.filter((message) => (message.data[0] & 0xf0) === status)
  }
}

export class ManualTicker implements Ticker {
  private onTick: (() => void) | null = null

  start(onTick: () => void) {
    this.onTick = onTick
  }

  stop() {
    this.onTick = null
  }

  get isRunning() {
    return this.onTick !== null
  }

  tick() {
    this.onTick?.()
  }
}

// Plays rounds ahead only when told to, as a worker would in its own time.
export class ManualRoundPreviewer {
  wakes = 0
  disposed = false
  private queue: RoundQueue = {
    next: () => null,
    played: () => {},
    lost: () => {},
  }

  readonly create: CreateRoundPreviewer = (queue) => {
    this.queue = queue
    return {
      wake: () => this.wakes++,
      dispose: () => {
        this.disposed = true
      },
    }
  }

  // the next round the player wants played, without playing it yet
  take(): RoundJob | null {
    return this.queue.next()
  }

  // every round the player wants played, without playing any of them yet
  takeAll(): RoundJob[] {
    const jobs: RoundJob[] = []
    for (let job = this.take(); job !== null; job = this.take()) {
      jobs.push(job)
    }
    return jobs
  }

  // hands back what a round taken earlier played
  finish(job: RoundJob) {
    this.queue.played(playJob(job))
  }

  // hands back a round taken earlier unplayed, as a failed worker does
  lose(job: RoundJob) {
    this.queue.lost(job)
  }
}

export class FakeClock {
  time = 0

  now = () => this.time
}

// The start of a SoundFont, or with another kind, some other RIFF file.
export const soundBank = (kind = "sfbk") =>
  new TextEncoder().encode(`RIFF\0\0\0\0${kind}rest`).buffer as ArrayBuffer

/**
 * Storage remembering that no output was chosen, where a first run would
 * start with the built-in synth: for tests about nothing being routed, or
 * that route only what they tick.
 */
export const noOutputsChosen = (): Storage => {
  const data = new Map<string, string>([
    [
      "midiseq.midiOutputs",
      JSON.stringify({ all: [], voices: [null, null, null, null] }),
    ],
  ])
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value)
    },
    removeItem: (key) => {
      data.delete(key)
    },
    clear: () => data.clear(),
    key: () => null,
    get length() {
      return data.size
    },
  }
}

/** In-process transport for UI tests; session and worker runner stay real. */
export const immediateMidiImportSession = () =>
  new MidiImportSession(() => {
    const run = createMidiImportRunner()
    const worker = {
      onmessage: null as
        | ((event: MessageEvent<MidiImportReply>) => void)
        | null,
      postMessage(request: MidiImportRequest) {
        this.onmessage?.({
          data: run(request).reply,
        } as MessageEvent<MidiImportReply>)
      },
      terminate() {},
    }
    return worker as unknown as Worker
  })

/**
 * A stand-in for the browser's file pickers, holding one file in memory:
 * `opened` is the text it opens with, and `written` what has been saved.
 */
export const fakeFiles = (opened = "", name = "song.midiseq.json") => {
  const written: string[] = []
  const handle = {
    name,
    getFile: async () => ({ name, text: async () => opened }),
    createWritable: async () => ({
      write: async (text: string) => {
        written.push(text)
      },
      close: async () => {},
    }),
  } as unknown as FileSystemFileHandle
  return {
    written,
    service: new FileService({
      showOpenFilePicker: async () => [handle],
      showSaveFilePicker: async () => handle,
    }),
  }
}
