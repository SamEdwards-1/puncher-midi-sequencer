import { MIDISink } from "./MIDISink"

/** The part of spessasynth's synthesizer we use. */
export interface SynthLike {
  connect(node: AudioNode): unknown
  noteOn(
    channel: number,
    note: number,
    velocity: number,
    options?: { time: number },
  ): void
  noteOff(channel: number, note: number, options?: { time: number }): void
  controllerChange(
    channel: number,
    controller: number,
    value: number,
    options?: { time: number },
  ): void
  programChange(
    channel: number,
    program: number,
    options?: { time: number },
  ): void
  isReady: Promise<unknown>
  /**
   * Seconds the synth's own clock is behind the audio context's: the audio it
   * has missed (missedBlocks.worklet.js). None where left out.
   */
  clockLag?(): number
  soundBankManager: {
    addSoundBank(data: ArrayBuffer, id: string): unknown
  }
}

export interface SoundFontSynthOptions {
  createSynth?: (context: AudioContext) => Promise<SynthLike>
  now?: () => number
}

// Leave the worklet time to receive a scheduled MIDI message before its
// audio block is rendered.
const WORKLET_LEAD_MS = 25

const defaultCreateSynth = async (
  context: AudioContext,
): Promise<SynthLike> => {
  const { WorkletSynthesizer } = await import("spessasynth_lib")
  // first, as it wraps the processors registered after it
  await context.audioWorklet.addModule(
    new URL("./missedBlocks.worklet.js", import.meta.url),
  )
  await context.audioWorklet.addModule(
    new URL(
      "spessasynth_lib/dist/spessasynth_processor.min.js",
      import.meta.url,
    ),
  )
  let lag = 0
  const synth = new WorkletSynthesizer(context, {
    audioNodeCreators: {
      worklet: (context, name, options) => {
        const node = new AudioWorkletNode(context, name, options)
        node.port.addEventListener("message", ({ data }) => {
          if (data.type === "missedBlocks") {
            lag = data.seconds
          }
        })
        return node
      },
    },
  })
  return Object.assign(synth as unknown as SynthLike, { clockLag: () => lag })
}

/**
 * The built-in sound: a SoundFont synth on an AudioWorklet, voiced per MIDI
 * channel the way Signal voices its tracks. It takes the same bytes a MIDI
 * port does, so the router can send to it like any other output.
 *
 * It can be made, and given its SoundFont, while the audio context is still
 * waiting for a click to start, so it is ready the moment one comes.
 */
export class SoundFontSynth implements MIDISink {
  readonly takesPrograms = true
  private synth: SynthLike | null = null
  private created: Promise<SynthLike> | null = null
  private loaded = false
  // when each key's latest note-on was scheduled, by channel and note
  private readonly lastNoteOn = new Map<number, number>()

  constructor(
    private readonly context: AudioContext,
    private readonly options: SoundFontSynthOptions = {},
  ) {}

  get isLoaded(): boolean {
    return this.loaded
  }

  /** Swaps in a SoundFont, the first one or another. */
  async loadSoundFont(data: ArrayBuffer) {
    this.created ??= (this.options.createSynth ?? defaultCreateSynth)(
      this.context,
    ).then(
      (synth) => {
        synth.connect(this.context.destination)
        return synth
      },
      (error) => {
        // tried afresh next time, rather than failing for good
        this.created = null
        throw error
      },
    )
    const synth = await this.created
    // a copy, as the bytes may be handed over to the worklet's thread
    await synth.soundBankManager.addSoundBank(data.slice(0), "main")
    await synth.isReady
    this.synth = synth
    this.loaded = true
  }

  // Channels arrive 1-based, as the rest of the app uses them.
  send(data: number[], timestamp?: number) {
    const synth = this.synth
    if (synth === null || data.length < 2) {
      return
    }
    const status = data[0] & 0xf0
    const channel = data[0] & 0x0f
    // the synth compares times with its own clock, not the context's
    const time = this.timeOf(timestamp) - (synth.clockLag?.() ?? 0)
    const options = { time }
    const [, first, second] = data
    const key = channel * 128 + first

    // a note-on with no velocity is a note-off
    const noteOff = status === 0x80 || (status === 0x90 && !(second > 0))

    switch (status) {
      case 0x90:
      case 0x80:
        if (noteOff) {
          // Never before its note-on: the synth ends the oldest note of a key
          // and ignores a note-off with none sounding, so one that lands
          // ahead of its note-on leaves that note sounding for good. The two
          // can swap when they are scheduled close together, as the mapping
          // from the clock the router uses to the audio clock drifts.
          synth.noteOff(channel, first, {
            time: Math.max(time, this.lastNoteOn.get(key) ?? 0),
          })
        } else {
          this.lastNoteOn.set(key, time)
          synth.noteOn(channel, first, second, options)
        }
        break
      case 0xb0:
        synth.controllerChange(channel, first, second ?? 0, options)
        break
      case 0xc0:
        synth.programChange(channel, first, options)
        break
    }
  }

  setProgram(channel: number, program: number) {
    this.synth?.programChange(channel - 1, program)
  }

  minimumLeadMs(now: number): number {
    const output = this.outputTimestamp()
    if (output !== null) {
      const earliestOutput =
        output.performanceTime +
        (this.context.currentTime - output.contextTime) * 1000
      return Math.max(0, earliestOutput - now) + WORKLET_LEAD_MS
    }
    return this.estimatedLatency() * 1000 + WORKLET_LEAD_MS
  }

  private outputTimestamp(): {
    contextTime: number
    performanceTime: number
  } | null {
    const stamp = this.context.getOutputTimestamp?.()
    return stamp !== undefined &&
      typeof stamp.contextTime === "number" &&
      stamp.contextTime > 0 &&
      typeof stamp.performanceTime === "number" &&
      Number.isFinite(stamp.performanceTime)
      ? {
          contextTime: stamp.contextTime,
          performanceTime: stamp.performanceTime,
        }
      : null
  }

  private estimatedLatency(): number {
    return (this.context.baseLatency ?? 0) + (this.context.outputLatency ?? 0)
  }

  // The router uses performance.now() timestamps. Correlate that clock with
  // the sample reaching the output device, including its buffered latency.
  private timeOf(timestamp?: number): number {
    const now = this.options.now?.() ?? performance.now()
    const at = timestamp ?? now
    const output = this.outputTimestamp()
    return Math.max(
      this.context.currentTime,
      output === null
        ? this.context.currentTime + (at - now) / 1000 - this.estimatedLatency()
        : output.contextTime + (at - output.performanceTime) / 1000,
    )
  }
}
