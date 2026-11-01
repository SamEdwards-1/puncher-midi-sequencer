/**
 * A main's voice outputs (#464), in the transport bar beside the host's
 * state: this main's number (what a voice output picks it by) and which of
 * its voices a voice output plays, as the menu's title so it shows without
 * opening, and the switch that makes this instance a voice output itself.
 * Nothing for a voice output, or a native without them.
 */
import { FC } from "react"
import { MenuBarMenu, MenuItem } from "../components/ui/Menu"
import { useMobxGetter } from "../hooks/useMobxSelector"
import { useFormat, useLocalization } from "../localize/useLocalization"
import type { VoiceOutputsStore } from "./VoiceOutputsStore"

export const LinkedVoices: FC<{ store: VoiceOutputsStore }> = ({ store }) => {
  const outputs = useMobxGetter(store, "outputs")
  const localized = useLocalization()
  const format = useFormat()
  if (outputs === null || outputs.role !== "main") return null
  const label =
    outputs.linkedVoices.length === 0
      ? format("plugin-outputs-none", { instance: outputs.instance })
      : format("plugin-outputs-linked", {
          instance: outputs.instance,
          voices: outputs.linkedVoices.map((voice) => voice + 1).join(", "),
        })
  return (
    <MenuBarMenu label={label}>
      {(close) => (
        <MenuItem close={close} onSelect={() => store.becomeVoiceOutput()}>
          {localized["plugin-outputs-make"]}
        </MenuItem>
      )}
    </MenuBarMenu>
  )
}
