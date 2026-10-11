import {
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  useEffect,
  useRef,
} from "react"

// how long a touch is held, and how far it may wander, to be a long-press
export const LONG_PRESS_MS = 500
const SLOP = 8

/**
 * A touch held still for half a second, the touch screen's right-click:
 * `onLongPress` is given whatever the handlers were made for, and where the
 * press is, for a menu to open there. The click a long-press can end with is
 * swallowed, so a dot isn't toggled by it too. A mouse has its right button,
 * so only a finger or a pen long-presses.
 */
export const useLongPress = <T>(
  onLongPress: (target: T, at: { x: number; y: number }) => void,
) => {
  const press = useRef<{ timer: number; x: number; y: number } | null>(null)
  // whether the press now ending was a long one, whose click is not a click
  const fired = useRef(false)
  // the latest, so a press already under way calls what is current
  const latest = useRef(onLongPress)
  latest.current = onLongPress

  const cancel = () => {
    if (press.current !== null) {
      window.clearTimeout(press.current.timer)
      press.current = null
    }
  }
  // a press still waiting when the dots go is let go with them
  useEffect(
    () => () => {
      if (press.current !== null) window.clearTimeout(press.current.timer)
    },
    [],
  )

  return (target: T) => ({
    onPointerDown: (event: ReactPointerEvent<HTMLElement>) => {
      cancel()
      fired.current = false
      if (event.pointerType === "mouse" || event.button !== 0) {
        return
      }
      const at = { x: event.clientX, y: event.clientY }
      press.current = {
        ...at,
        timer: window.setTimeout(() => {
          press.current = null
          fired.current = true
          latest.current(target, at)
        }, LONG_PRESS_MS),
      }
    },
    onPointerMove: (event: ReactPointerEvent<HTMLElement>) => {
      const from = press.current
      if (
        from !== null &&
        Math.hypot(event.clientX - from.x, event.clientY - from.y) > SLOP
      ) {
        cancel()
      }
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onClickCapture: (event: ReactMouseEvent<HTMLElement>) => {
      if (fired.current) {
        fired.current = false
        event.preventDefault()
        event.stopPropagation()
      }
    },
  })
}
