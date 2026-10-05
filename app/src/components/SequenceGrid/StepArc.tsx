import { FC, useEffect, useRef } from "react"
import { useStores } from "../../hooks/useStores"
import { StepArcGraphic } from "./StepArcGraphic"

/**
 * A short arc riding the playing step's ring, once round in the time the
 * step lasts: from the top, clockwise, back to the top as the next step
 * takes over. Round after round while Hold keeps the step. A step a click
 * auditions shows it just the same.
 *
 * It sits over the step's 2px border, in the step's own text colour, and
 * turns every frame, set on the element rather than rendered. The step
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
        element.style.transform = `rotate(${progress * 360}deg)`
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

  return <StepArcGraphic ref={arc} style={{ visibility: "hidden" }} />
}
