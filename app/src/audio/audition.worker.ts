/**
 * The plug-in editor's audition synth (#466), off the page's thread: loads
 * the SoundFont once, when the editor opens, then renders each step's
 * audition (auditionRender.ts) a chunk at a time, yielding between chunks
 * so a newer audition or a cancel supersedes it at once.
 *
 * The .sf3's samples are Ogg Vorbis, decoded the first time a note needs
 * them: 40 to 100 ms on an instrument's first audition. So `warm` decodes
 * the patch's instruments ahead of it (after the load, and again when an
 * instrument changes), leaving only the render itself for a click.
 *
 * The SoundFont is parsed once and shared by a fresh synth per audition, so
 * nothing of one audition (a held note, a reverb tail, a controller) carries
 * into the next. A synth is dropped, never destroySynthProcessor()'d: that
 * would destroy the shared sound bank too.
 * Protocol: AuditionWorkerRequest / AuditionWorkerReply (auditionRender.ts).
 */
import {
  type BasicSoundBank,
  SoundBankLoader,
  SpessaSynthProcessor,
} from "spessasynth_core"
import {
  type AuditionInstrument,
  type AuditionWorkerReply,
  type AuditionWorkerRequest,
  renderAudition,
} from "./auditionRender"
import { BLOCK } from "./synthPlay"

let bank: BasicSoundBank | null = null
// the instruments to warm once the bank is loaded
let warmAfterLoad: AuditionInstrument[] = []
// the audition being rendered; a request or cancel moves it on
let current = 0

const reply = (message: AuditionWorkerReply, transfer: Transferable[] = []) =>
  (self as unknown as Worker).postMessage(message, transfer)

const yieldToMessages = () =>
  new Promise<void>((resolve) => setTimeout(resolve, 0))

// every sample each instrument's preset plays, decoded (and kept, on the
// sample) now rather than at its first note
const warm = (instruments: AuditionInstrument[]) => {
  if (bank === null) {
    warmAfterLoad = instruments
    return
  }
  for (const { program, drums } of instruments) {
    const preset = bank.getPreset(
      { program, bankMSB: 0, bankLSB: 0, isGMGSDrum: drums },
      "gs",
    )
    for (const zone of preset?.zones ?? [])
      for (const instrumentZone of zone.instrument.zones)
        instrumentZone.sample.getAudioData()
  }
}

const load = async (url: string) => {
  try {
    const response = await fetch(url)
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    bank = SoundBankLoader.fromArrayBuffer(await response.arrayBuffer())
    reply({ type: "loaded" })
    warm(warmAfterLoad)
  } catch (error) {
    reply({
      type: "failed",
      message: error instanceof Error ? error.message : String(error),
    })
  }
}

self.onmessage = async ({ data }: MessageEvent<AuditionWorkerRequest>) => {
  if (data.type === "load") {
    await load(data.url)
    return
  }
  if (data.type === "warm") {
    warm(data.instruments)
    return
  }
  current += 1
  if (data.type === "cancel" || bank === null) return
  const mine = current
  const { request } = data
  const synth = new SpessaSynthProcessor(request.sampleRate, {
    eventsEnabled: false,
    maxBufferSize: BLOCK,
  })
  synth.soundBankManager.addSoundBank(bank, "main")
  await synth.processorInitialized
  // a busy step is heard in full, not cut down to the live voice cap
  synth.setSystemParameter("autoAllocateVoices", true)
  await renderAudition(synth, request, async (samples, at, done) => {
    if (mine !== current) return false
    reply({ type: "chunk", id: request.id, at, samples, done }, [
      samples.buffer,
    ])
    if (!done) await yieldToMessages()
    return mine === current
  })
}
