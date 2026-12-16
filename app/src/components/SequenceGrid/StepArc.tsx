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
export const StepArc: FC<{ frames?: string[] }> = ({ frames }) => {
  const { player } = useStores()
  const arc = useRef<SVGSVGElement>(null)
  const onscreen = useOnscreen(arc)

  useEffect(() => {
    const element = arc.current
    if (element === null) {
      return
    }
    const avatar = frames
      ? element
          .closest(".ds-step")
          ?.querySelector<SVGPathElement>(".ds-step-avatar path")
      : null
    const idle = avatar?.getAttribute("d")
    let last: string | undefined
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
        if (avatar && frames) {
          const shape =
            frames[
              Math.min(frames.length - 1, Math.floor(progress * frames.length))
            ]
          if (shape !== last) {
            avatar.setAttribute("d", shape)
            last = shape
          }
        }
      }
      if (onscreen && player.sounding()) {
        frame = requestAnimationFrame(draw)
      }
    }
    draw()
    return () => {
      cancelAnimationFrame(frame)
      // An edit may have already replaced the path with a new idle tile.
      if (avatar && idle && avatar.getAttribute("d") === last)
        avatar.setAttribute("d", idle)
    }
  }, [player, onscreen, frames])

  return (
    <StepArcGraphic
      className="ds-step-progress"
      ref={arc}
      style={{ visibility: "hidden" }}
    />
  )
}
