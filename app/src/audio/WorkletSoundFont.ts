import type { SynthLike } from "../services/SoundFontSynth"
import workletUrl from "./soundFont.worklet?worker&url"
import {
  SOUNDFONT_PROCESSOR,
  type SoundFontMessage,
  type SoundFontReply,
} from "./soundFontMessages"

/** The live synth's small main-thread bridge; all rendering stays in the worklet. */
export class WorkletSoundFont implements SynthLike {
  readonly isReady: Promise<void>
  private readonly node: AudioWorkletNode
  private request = 0
  private readonly loading = new Map<
    number,
    { resolve: () => void; reject: (error: Error) => void }
  >()

  static async create(context: AudioContext): Promise<WorkletSoundFont> {
    await context.audioWorklet.addModule(workletUrl)
    return new WorkletSoundFont(context)
  }

  private constructor(context: AudioContext) {
    this.node = new AudioWorkletNode(context, SOUNDFONT_PROCESSOR, {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [2],
    })
    this.isReady = new Promise<void>((resolve, reject) => {
      const fail = (error: Error) => {
        reject(error)
        for (const pending of this.loading.values()) {
          pending.reject(error)
        }
        this.loading.clear()
      }
      this.node.onprocessorerror = () => fail(new Error("The sound processor stopped"))
      this.node.port.onmessage = ({ data }: MessageEvent<SoundFontReply>) => {
        if (data.type === "ready") {
          resolve()
        } else if (data.type === "loaded") {
          this.loading.get(data.request)?.resolve()
          this.loading.delete(data.request)
        } else if (data.request !== undefined) {
          this.loading.get(data.request)?.reject(new Error(data.message))
          this.loading.delete(data.request)
        } else {
          fail(new Error(data.message))
        }
      }
    })
  }

  connect(node: AudioNode) {
    return this.node.connect(node)
  }

  readonly soundBankManager = {
    addSoundBank: async (data: ArrayBuffer, id: string): Promise<void> => {
      await this.isReady
      const request = ++this.request
      return new Promise<void>((resolve, reject) => {
        this.loading.set(request, { resolve, reject })
        this.post({ type: "load", request, data, id }, [data])
      })
    },
  }

  private post(message: SoundFontMessage, transfer: Transferable[] = []) {
    this.node.port.postMessage(message, transfer)
  }

  private send(data: number[], options?: { time: number }) {
    this.post({ type: "midi", data, time: options?.time ?? 0 })
  }

  noteOn(channel: number, note: number, velocity: number, options?: { time: number }) {
    this.send([0x90 | channel, note, velocity], options)
  }

  noteOff(channel: number, note: number, options?: { time: number }) {
    this.send([0x80 | channel, note, 0], options)
  }

  controllerChange(channel: number, controller: number, value: number, options?: { time: number }) {
    this.send([0xb0 | channel, controller, value], options)
  }

  programChange(channel: number, program: number, options?: { time: number }) {
    this.send([0xc0 | channel, program], options)
  }
}
