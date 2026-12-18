/**
 * Settings → General in the plug-in editor (#466): what a step audition does,
 * which depends on the built-in sound. It always goes out as MIDI (#499), and
 * plays on the plug-in's own output once the sound is ready. No control here:
 * this note is the only place a failed SoundFont load shows.
 */
import { FC } from "react"
import { useMobxGetter } from "../hooks/useMobxSelector"
import { Localized } from "../localize/useLocalization"
import type { BridgePlayer } from "./BridgePlayer"

export const AuditionSettings: FC<{ player: BridgePlayer }> = ({ player }) => {
  const state = useMobxGetter(player, "soundState")
  return (
    <p className="m-0 text-small text-fg-tertiary" aria-live="polite">
      <Localized
        name={
          state === "loading"
            ? "plugin-audition-sound-loading"
            : state === "ready"
              ? "plugin-audition-sound-ready"
              : "plugin-audition-sound-failed"
        }
      />
    </p>
  )
}
