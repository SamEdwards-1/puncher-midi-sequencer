/**
 * Settings → General in the plug-in editor (#466): whether a step audition
 * also goes out as MIDI. Off by default: an audition is heard on the
 * plug-in's own output through the built-in sound, so a listening
 * instrument doesn't double it. The setting is kept and saved natively
 * (`auditionMidi`, the state chunk's AUDN). While the sound loads, or if it
 * fails, an audition is MIDI only, and the note says so.
 */
import { FC } from "react"
import { Checkbox } from "../components/ui/Checkbox"
import { useMobxGetter } from "../hooks/useMobxSelector"
import { Localized, useLocalization } from "../localize/useLocalization"
import type { BridgePlayer } from "./BridgePlayer"

export const AuditionSettings: FC<{ player: BridgePlayer }> = ({ player }) => {
  const localized = useLocalization()
  const send = useMobxGetter(player, "auditionMidi")
  const state = useMobxGetter(player, "soundState")
  return (
    <div className="flex flex-col gap-1">
      <Checkbox
        label={localized["plugin-audition-midi"]}
        checked={send}
        onChange={player.setAuditionMidi}
      />
      <p className="m-0 text-small text-fg-tertiary" aria-live="polite">
        <Localized
          name={
            state === "loading"
              ? "plugin-audition-sound-loading"
              : state === "ready"
                ? "plugin-audition-midi-note"
                : "plugin-audition-sound-failed"
          }
        />
      </p>
    </div>
  )
}
