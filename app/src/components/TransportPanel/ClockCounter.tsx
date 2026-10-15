import { useEffect, useState } from "react"
import { useMobxGetter } from "../../hooks/useMobxSelector"
import { usePlayer } from "../../hooks/usePlayer"
import { useStores } from "../../hooks/useStores"
import { useFormat, useLocalization } from "../../localize/useLocalization"

/** Musical position uses the same four quarter notes per bar as step paces.
 * Only this small readout renders on a beat; the toolbar stays untouched. */
export const ClockCounter = ({ phone = false }: { phone?: boolean }) => {
  const { player } = useStores()
  const { isPlaying, isPaused } = usePlayer()
  const preview = useMobxGetter(player, "preview")
  const localized = useLocalization()
  const format = useFormat()
  const [clock, setClock] = useState(() => ({
    elapsed: Math.floor(player.transportBeat() + 1e-8),
    visible: player.sounding(),
  }))

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new preview restarts the animation loop
  useEffect(() => {
    let frame = 0
    const update = () => {
      const elapsed = Math.floor(player.transportBeat() + 1e-8)
      const visible = player.sounding()
      setClock((previous) =>
        previous.elapsed === elapsed && previous.visible === visible
          ? previous
          : { elapsed, visible },
      )
      if (visible && !(isPlaying && isPaused))
        frame = requestAnimationFrame(update)
    }
    update()
    return () => cancelAnimationFrame(frame)
  }, [player, isPlaying, isPaused, preview])

  if (!isPlaying && !clock.visible) return null
  const { elapsed } = clock
  const measure = Math.floor(elapsed / 4) + 1
  const beat = (elapsed % 4) + 1
  return (
    <div
      role="timer"
      aria-live="off"
      aria-label={format("sequencer-clock-counter-value", { measure, beat })}
      title={localized["sequencer-clock-counter"]}
      data-testid="clock-counter"
      className="flex flex-none flex-col items-center justify-center text-fg-secondary"
    >
      <bdi
        dir="ltr"
        className={`font-mono tabular-nums ${phone ? "text-small" : "text-body"}`}
      >
        {String(measure).padStart(3, "0")}:{String(beat).padStart(2, "0")}
      </bdi>
    </div>
  )
}
