import { SoundBankLoader, SpessaSynthProcessor } from "spessasynth_core"
import {
  SOUNDFONT_PROCESSOR,
  type SoundFontMessage,
  type SoundFontReply,
} from "./soundFontMessages"

// AudioWorklet globals are not included in TypeScript's DOM declarations.
declare const sampleRate: number
declare const currentTime: number
declare class AudioWorkletProcessor {
  readonly port: MessagePort
}
declare function registerProcessor(
  name: string,
  processor: typeof SoundFontProcessor,
): void

/**
 * Schedules MIDI against the audio block's clock. The synth's own time only
 * counts samples it rendered: initialization or a missed block can leave
 * that counter behind AudioContext.currentTime for the rest of the session.
 * Feed it messages when their audio frames arrive, without a second queue
 * on that independent clock.
 */
export class SoundFontProcessor extends AudioWorkletProcessor {
  private readonly synth = new SpessaSynthProcessor(sampleRate)
  private readonly pending: Extract<SoundFontMessage, { type: "midi" }>[] = []

  constructor() {
    super()
    this.synth.processorInitialized.then(
      () => this.reply({ type: "ready" }),
      (error) => this.fail(error),
    )
    this.port.onmessage = ({ data }: MessageEvent<SoundFontMessage>) => {
      if (data.type === "midi") {
        this.pending.push(data)
        this.pending.sort((a, b) => a.time - b.time)
      } else {
        void this.load(data)
      }
    }
  }

  private reply(message: SoundFontReply) {
    this.port.postMessage(message)
  }

  private fail(error: unknown, request?: number) {
    this.reply({
      type: "error",
      request,
      message: error instanceof Error ? error.message : String(error),
    })
  }

  private async load(message: Extract<SoundFontMessage, { type: "load" }>) {
    try {
      await this.synth.processorInitialized
      this.synth.soundBankManager.addSoundBank(
        SoundBankLoader.fromArrayBuffer(message.data),
        message.id,
      )
      this.reply({ type: "loaded", request: message.request })
    } catch (error) {
      this.fail(error, message.request)
    }
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const [left, right] = outputs[0]
    const end = currentTime + left.length / sampleRate
    let frame = 0
    while (this.pending.length > 0 && this.pending[0].time < end) {
      const message = this.pending.shift()!
      const at = Math.min(
        left.length,
        Math.max(frame, Math.round((message.time - currentTime) * sampleRate)),
      )
      if (at > frame) {
        this.synth.process(left, right, frame, at - frame)
      }
      this.synth.processMessage(message.data)
      frame = at
    }
    if (frame < left.length) {
      this.synth.process(left, right, frame, left.length - frame)
    }
    return true
  }
}

registerProcessor(SOUNDFONT_PROCESSOR, SoundFontProcessor)
