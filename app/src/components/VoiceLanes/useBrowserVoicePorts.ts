/**
 * The browser's voice port choices (#572): the Web MIDI outputs a voice can
 * be sent to, and the voice's own, which are MIDIDeviceStore.outputNames.voices
 * — the very setting Settings → MIDI → Voice outputs edits, so a change in
 * either is the other's, saved where it was. Browser only (it reads the
 * MIDI devices): handed to the strip through platform/browserUI.tsx, never
 * imported by the plug-in editor.
 */
import { VoiceIndex } from "@midiseq/core"
import { useMIDIDevice } from "../../hooks/useMIDIDevice"
import { useFormat, useLocalization } from "../../localize/useLocalization"
import type { VoicePortChoices } from "../../platform/PlatformUI"
import { BUILTIN_OUTPUT } from "../../stores/MIDIDeviceStore"

export const useBrowserVoicePorts = (): VoicePortChoices => {
  const localized = useLocalization()
  const format = useFormat()
  const { outputNames, connectedOutputNames, setVoiceOutput } = useMIDIDevice()
  const chosen = outputNames.voices
  // a remembered port that isn't plugged in stays listed, as in Settings, so
  // it can be seen and changed
  const names = [
    ...connectedOutputNames,
    ...new Set(
      chosen.filter(
        (name): name is string =>
          name !== null && !connectedOutputNames.includes(name),
      ),
    ),
  ]
  return {
    chosen,
    ports: names.map((name) => {
      // the built-in synth is saved by its English name, shown by its own
      const shown =
        name === BUILTIN_OUTPUT ? localized["sequencer-builtin-synth"] : name
      return {
        name,
        label: connectedOutputNames.includes(name)
          ? shown
          : format("sequencer-output-disconnected", { name: shown }),
      }
    }),
    choose: (voice: VoiceIndex, port: string | null) =>
      setVoiceOutput(voice, port),
  }
}
