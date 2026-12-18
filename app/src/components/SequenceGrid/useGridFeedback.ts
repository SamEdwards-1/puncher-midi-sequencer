import { comparer } from "mobx"
import { type RefObject, useLayoutEffect, useRef } from "react"

/** Content feedback is separate from selection/playback and explicit edits.
 * Only changed surfaces animate. No geometry reads, one animation per pad,
 * bounded entry stagger, and cancellation before replacement or unmount.
 */
export const useGridFeedback = <T>(
  root: RefObject<HTMLElement | null>,
  signatures: readonly T[],
  operation: unknown,
  landing: number,
) => {
  const previous = useRef<{
    signatures: readonly T[]
    operation: unknown
    landing: number
  } | null>(null)
  const running = useRef(new Map<HTMLElement, Animation>())
  useLayoutEffect(() => {
    const before = previous.current
    previous.current = { signatures, operation, landing }
    const animations = running.current
    for (const [element, animation] of animations) {
      if (!element.isConnected) {
        animation.cancel()
        animations.delete(element)
      }
    }
    if (
      !root.current ||
      typeof Element.prototype.animate !== "function" ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      for (const animation of animations.values()) animation.cancel()
      animations.clear()
      return
    }
    if (
      before &&
      (before.operation !== operation || before.landing !== landing)
    ) {
      for (const animation of animations.values()) animation.cancel()
      animations.clear()
      return
    }
    const pads = root.current.querySelectorAll<HTMLElement>("[data-step-index]")
    for (const pad of pads) {
      const index = Number(pad.dataset.stepIndex)
      // Newly added pads already have the grid's arrival motion.
      if (
        before &&
        (before.signatures[index] === undefined ||
          comparer.structural(before.signatures[index], signatures[index]))
      )
        continue
      const surface = pad.querySelector<HTMLElement>(".ds-step-surface")
      if (!surface) continue
      animations.get(surface)?.cancel()
      const animation = surface.animate(
        before
          ? [
              { transform: "scale(0.96)", opacity: 0.65 },
              { transform: "scale(1)", opacity: 1 },
            ]
          : [
              { transform: "translateY(6px) scale(0.96)", opacity: 0 },
              { transform: "none", opacity: 1 },
            ],
        {
          duration: before ? 160 : 240,
          delay: before ? 0 : Math.min(index * 12, 120),
          easing: "cubic-bezier(0.2,0,0,1)",
          fill: "backwards",
        },
      )
      animations.set(surface, animation)
      animation.onfinish = () => {
        if (animations.get(surface) === animation) animations.delete(surface)
        animation.cancel()
      }
    }
  }, [root, signatures, operation, landing])
  useLayoutEffect(
    () => () => {
      for (const animation of running.current.values()) animation.cancel()
      running.current.clear()
      previous.current = null
    },
    [],
  )
}
