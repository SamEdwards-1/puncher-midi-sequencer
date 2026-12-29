/**
 * The plug-in editor's voice instrument (#466): the browser's General MIDI
 * picker and link (components/VoiceLanes/InstrumentPicker.tsx), saved with
 * the patch as there. The built-in sound plays it for step auditions only;
 * sequencing stays MIDI, which sends no program change for it (#425), so
 * there is no synth mute here.
 */
import { FC } from "react"
import { InstrumentPicker } from "../components/VoiceLanes/InstrumentPicker"
import type { InstrumentFieldProps } from "../platform/PlatformUI"

export const PluginInstrumentField: FC<InstrumentFieldProps> = (props) => (
  <InstrumentPicker {...props} enabled />
)
