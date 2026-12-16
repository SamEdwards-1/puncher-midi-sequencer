import { FC, useEffect, useRef } from "react"
import { useOnscreen } from "../../hooks/useOnscreen"
import { useStores } from "../../hooks/useStores"
import { StepArcGraphic } from "./StepArcGraphic"

/**
 * A short spinner around the step number, once round in the time the
 * step lasts: from the top, clockwise, back to the top as the next step
 * takes over. Round after round while Hold keeps the step. A step a click
 * auditions shows it just the same.
 *
 * It sits inside the pad, in the step's own text colour, and
 * advances every frame, set on the element rather than rendered. The step
 * shows it only while it is the one playing, so it goes when the step does.
 *
 * Each frame writes only what changed, so a frame where the step holds still
 * invalidates no style, and the loop stops while the pad is scrolled out of
 * view, its first frame back reading the clock where playback is now (#334).
 */
export const StepArc: FC<{ dance?: boolean }> = ({ dance }) => {
  const { player } = useStores()
  const arc = useRef<SVGSVGElement>(null)
  const onscreen = useOnscreen(arc)

  useEffect(() => {
    const element = arc.current
    if (element === null) {
      return
    }
    const avatar = dance
      ? element
          .closest(".ds-step")
          ?.querySelector<SVGElement>(".ds-step-avatar")
      : null
    let frame = 0
    // the last progress written, so an unchanged frame touches nothing
    let drawn: number | null = null
    const draw = () => {
      // the stored step the sequence plays, which differs from the one
      // shown while Flip is held; else the one a click is auditioning
      const step = player.step ?? player.preview?.step ?? null
      const progress = step === null ? null : player.playhead(step)
      // between a step ending and the next being shown it keeps where it got
      if (progress !== null && progress !== drawn) {
        drawn = progress
        element.style.strokeDashoffset = String(7.5 - progress * 360)
        element.style.visibility = "visible"
        element.dataset.progress = String(progress)
        // Scrub the paused one-second animation from the audio clock.
        avatar?.style.setProperty("--dance-delay", `-${progress}s`)
      }
      if (onscreen && player.sounding()) {
        frame = requestAnimationFrame(draw)
      }
    }
    draw()
    return () => {
      cancelAnimationFrame(frame)
      avatar?.style.removeProperty("--dance-delay")
    }
  }, [player, onscreen, dance])

  return (
    <StepArcGraphic
      className="ds-step-progress"
      ref={arc}
      style={{ visibility: "hidden" }}
    />
  )
}
