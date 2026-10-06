import { FC, useEffect, useRef } from "react"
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
 */
export const StepArc: FC = () => {
  const { player } = useStores()
  const arc = useRef<SVGSVGElement>(null)

  useEffect(() => {
    const element = arc.current
    if (element === null) {
      return
    }
    let frame = 0
    const draw = () => {
      // the stored step the sequence plays, which differs from the one
      // shown while Flip is held; else the one a click is auditioning
      const step = player.step ?? player.preview?.step ?? null
      const progress = step === null ? null : player.playhead(step)
      // between a step ending and the next being shown it keeps where it got
      if (progress !== null) {
        element.style.strokeDashoffset = String(7.5 - progress * 360)
        element.style.visibility = "visible"
        element.dataset.progress = String(progress)
      }
      if (player.sounding()) {
        frame = requestAnimationFrame(draw)
      }
    }
    draw()
    return () => cancelAnimationFrame(frame)
  }, [player])

  return (
    <StepArcGraphic
      className="ds-step-progress"
      ref={arc}
      style={{ visibility: "hidden" }}
    />
  )
}
