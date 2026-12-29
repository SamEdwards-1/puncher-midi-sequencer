/**
 * What the audition synth plays for a step (#466): the same events the
 * MIDI audition sends (BridgePlayer.auditionEvents, played natively by
 * EngineRunner), turned into timed MIDI for the built-in sound as the MIDI
 * audition would sound through it. So: each voice's instrument first, as
 * the browser's built-in sound sets them; muted (or not soloed) voices
 * silent; modulation CCs only when they are sent; two voices on one note
 * sounding once (AllOutDedupe, the host output's own rule); and everything
 * still held let go at the step's length, where native cuts the MIDI one.
 */
import { controlChangeBytes, noteOffBytes, PatchJSON } from "@midiseq/core"
import type { TimedMessage } from "../audio/synthPlay"
import { AllOutDedupe } from "../services/AllOutDedupe"
import type { AuditionWireEvent } from "./nativeBridge"

export interface AuditionTiming {
  /** the host's tempo, BPM */
  tempo: number
  lengthBeats: number
  /** whether a voice is muted, or another is soloed */
  silenced: (voice: number) => boolean
  modulationCCs: boolean
}

/** The step's messages in time order, seconds from its start. */
export const auditionTimeline = (
  patch: PatchJSON,
  events: readonly AuditionWireEvent[],
  { tempo, lengthBeats, silenced, modulationCCs }: AuditionTiming,
): TimedMessage[] => {
  const seconds = (beat: number) => (beat * 60) / tempo
  const out: TimedMessage[] = patch.voices.map((voice) => ({
    time: 0,
    data: [0xc0 | ((voice.channel - 1) & 0x0f), voice.program],
  }))
  const dedupe = new AllOutDedupe()
  const timed = [...events]
    .filter((event) => event.beat < lengthBeats)
    .sort((a, b) => a.beat - b.beat)
  for (const event of timed) {
    const time = seconds(event.beat)
    const voice = event.voice ?? 0
    const sent =
      event.type === "noteOn"
        ? silenced(voice)
          ? []
          : dedupe.noteOn(voice, event.channel, event.number, event.value, time)
        : event.type === "noteOff"
          ? dedupe.noteOff(voice, event.channel, event.number)
          : modulationCCs || event.source !== "modulation"
            ? [controlChangeBytes(event.channel, event.number, event.value)]
            : []
    for (const data of sent) out.push({ time, data })
  }
  const end = seconds(lengthBeats)
  for (const { channel, note } of dedupe.heldNotes())
    out.push({ time: end, data: noteOffBytes(channel, note) })
  return out
}
