/**
 * The plug-in's voice port choices for the voice strip (#572): the ports
 * VoicePortsStore holds (#516), the same ones Settings → MIDI lists. Native
 * is authoritative, so a choice shows only once its `voicePorts` answers.
 */
import { useMobxGetter } from "../hooks/useMobxSelector"
import { useFormat } from "../localize/useLocalization"
import type { VoicePortChoices } from "../platform/PlatformUI"
import type { VoicePortsStore } from "./VoicePortsStore"

/** A hook bound to `store`, for the platform's `useVoicePorts` slot. */
export const voicePortChoices = (
  store: VoicePortsStore,
): (() => VoicePortChoices) => {
  // Made once per store, not per render: the field refreshes in an effect
  // keyed on `refresh`, so a new function each render would ask native to
  // list the computer's MIDI ports again on every redraw of the field.
  const choose: VoicePortChoices["choose"] = (voice, port) =>
    store.choose(voice, port)
  // as the choices open: a port added in loopMIDI shows up without
  // reloading the plug-in
  const refresh = () => store.refresh()
  return () => {
    const format = useFormat()
    const info = useMobxGetter(store, "ports")
    const available = info?.available ?? []
    const chosen = info?.voices ?? []
    // a saved port that isn't on the computer stays listed, so it can be
    // seen and changed; native doesn't send to it until it's back
    const names = [
      ...available,
      ...new Set(
        chosen.filter(
          (name): name is string => name !== null && !available.includes(name),
        ),
      ),
    ]
    return {
      chosen,
      ports: names.map((name) => ({
        name,
        label: available.includes(name)
          ? name
          : format("sequencer-output-disconnected", { name }),
      })),
      choose,
      refresh,
    }
  }
}
