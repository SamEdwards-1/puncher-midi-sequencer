/**
 * Feeding MIDI messages to spessasynth, shared by the browser's audio render
 * (renderAudio.ts) and the plug-in's step auditions (audition.worker.ts,
 * #466). Kept apart from both so the plug-in editor can bundle the synth
 * without the render's encoders and file writers: the plug-in bundle check
 * (app/scripts/pluginBundleCheck.ts) allows this module, and no other in
 * src/audio but the audition's.
 */
import { MIDIController, SpessaSynthProcessor } from "spessasynth_core"

/** A MIDI message and when it plays, in seconds from the start. */
export interface TimedMessage {
  time: number
  data: number[]
}

/** The synth reads its controls between blocks this long, as it does live. */
export const BLOCK = 128

/** Plays one MIDI message on the synth, its channels counted from 0. */
export const play = (
  synth: SpessaSynthProcessor,
  [status, first, second]: number[],
) => {
  const channel = status & 0x0f
  switch (status & 0xf0) {
    case 0x90:
      if (second > 0) {
        synth.noteOn(channel, first, second)
      } else {
        synth.noteOff(channel, first)
      }
      break
    case 0x80:
      synth.noteOff(channel, first)
      break
    case 0xb0:
      synth.controllerChange(channel, first as MIDIController, second)
      break
    case 0xc0:
      synth.programChange(channel, first)
      break
  }
}
