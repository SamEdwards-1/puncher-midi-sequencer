import { useEffect, useState } from "react"
import { useMobxGetter } from "../../hooks/useMobxSelector"
import { usePlayer } from "../../hooks/usePlayer"
import { useStores } from "../../hooks/useStores"
import { useFormat, useLocalization } from "../../localize/useLocalization"
import {
  type ClockPosition,
  clockPosition,
  formatClockPosition,
} from "./clockPosition"

/** The position as bars.beats.sixteenths (clockPosition.ts), in the host's
 * own format inside a DAW. Only this small readout renders, on a sixteenth;
 * the toolbar stays untouched. */
export const ClockCounter = ({ phone = false }: { phone?: boolean }) => {
  const { player } = useStores()
  const { isPlaying, isPaused } = usePlayer()
  const preview = useMobxGetter(player, "preview")
  const localized = useLocalization()
  const format = useFormat()
  const [clock, setClock] = useState(() => ({
    position: clockPosition(player.transportBeat()),
    visible: player.sounding(),
  }))

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new preview restarts the animation loop
  useEffect(() => {
    let frame = 0
    const update = () => {
      const position = clockPosition(player.transportBeat())
      const visible = player.sounding()
      setClock((previous) =>
        samePosition(previous.position, position) &&
        previous.visible === visible
          ? previous
          : { position, visible },
      )
      if (visible && !(isPlaying && isPaused))
        frame = requestAnimationFrame(update)
    }
    update()
    return () => cancelAnimationFrame(frame)
  }, [player, isPlaying, isPaused, preview])

  if (!isPlaying && !clock.visible) return null
  const { position } = clock
  return (
    <div
      role="timer"
      aria-live="off"
      aria-label={format("sequencer-clock-counter-value", {
        measure: position.bar,
        beat: position.beat,
        sixteenth: position.sixteenth,
      })}
      title={localized["sequencer-clock-counter"]}
      data-testid="clock-counter"
      className="flex flex-none flex-col items-center justify-center text-fg-secondary"
    >
      <bdi
        dir="ltr"
        className={`font-mono tabular-nums ${phone ? "text-small" : "text-body"}`}
      >
        {formatClockPosition(position)}
      </bdi>
    </div>
  )
}

const samePosition = (a: ClockPosition, b: ClockPosition) =>
  a.bar === b.bar && a.beat === b.beat && a.sixteenth === b.sixteenth
