/**
 * The voice's instrument in the browser app: the General MIDI program
 * picker and its link (InstrumentPicker.tsx), then the button that mutes the
 * built-in synth. Browser only — it reads the MIDI devices for the built-in
 * output — so it lives in its own module, handed to VoiceOptions through the
 * platform UI slot (platform/browserUI.tsx); the plugin editor never bundles
 * it (issue #425) and has its own (plugin/PluginInstrumentField.tsx, #466).
 */
import { FC } from "react"
import { useMobxGetter } from "../../hooks/useMobxSelector"
import { useStores } from "../../hooks/useStores"
import { useLocalization } from "../../localize/useLocalization"
import type { InstrumentFieldProps } from "../../platform/PlatformUI"
import { BUILTIN_OUTPUT } from "../../stores/MIDIDeviceStore"
import { IconButton } from "../ui/Button"
import { cn } from "../ui/cn"
import { VolumeHighIcon, VolumeOffIcon } from "../ui/mdi"
import { InstrumentPicker, sheetButton } from "./InstrumentPicker"

export const InstrumentField: FC<InstrumentFieldProps> = ({
  voiceIndex,
  layout,
}) => {
  const localized = useLocalization()
  // An instrument only means something to the built-in synth: the voice
  // reaches it when it is one of the outputs, or the voice's own. Otherwise
  // it is shown but can't be changed.
  const { midiDeviceStore } = useStores()
  const outputNames = useMobxGetter(midiDeviceStore, "outputNames")
  // the built-in synth's tick among the outputs in MIDI settings
  const builtInOn = outputNames.all.includes(BUILTIN_OUTPUT)
  const playsBuiltIn =
    builtInOn || outputNames.voices[voiceIndex] === BUILTIN_OUTPUT
  const { button, icon } = sheetButton(layout)

  return (
    <InstrumentPicker
      voiceIndex={voiceIndex}
      layout={layout}
      // muted, it has nothing to play the instrument
      enabled={playsBuiltIn}
      trailing={
        // the built-in synth muted, the group's last part
        <IconButton
          aria-label={localized["sequencer-synth-mute"]}
          aria-pressed={!builtInOn}
          title={localized["sequencer-synth-mute-hint"]}
          active={!builtInOn}
          className={cn("ds-field-button h-auto rounded-s-none", button)}
          onClick={() =>
            midiDeviceStore.toggleOutput(BUILTIN_OUTPUT, !builtInOn)
          }
        >
          {builtInOn ? (
            <VolumeHighIcon size={icon} />
          ) : (
            <VolumeOffIcon size={icon} />
          )}
        </IconButton>
      }
    />
  )
}
