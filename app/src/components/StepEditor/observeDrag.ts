export interface Drag {
  stopOnLeave?: boolean
  // how far the mouse is from where it went down, in pixels
  onMove?: (event: MouseEvent, delta: { x: number; y: number }) => void
  onUp?: (event: MouseEvent) => void
  // a press that never moved far enough to count as a drag
  onClick?: (event: MouseEvent) => void
}

// A hand never holds perfectly still; less than this is still a click.
const DRAG_THRESHOLD = 3

/**
 * Follows a drag from a mouse-down to its release, as Signal's control pane
 * does: listening on the document, so the drag carries on outside the
 * element and still ends wherever the button comes up.
 */
export const observeDrag = (
  down: MouseEvent,
  { onMove, onUp, onClick, stopOnLeave = false }: Drag,
) => {
  let moved = false
  let ended = false

  const move = (event: MouseEvent) => {
    const delta = {
      x: event.clientX - down.clientX,
      y: event.clientY - down.clientY,
    }
    moved ||= Math.hypot(delta.x, delta.y) >= DRAG_THRESHOLD
    if (moved) {
      onMove?.(event, delta)
    }
  }

  const finish = (event: MouseEvent, click: boolean) => {
    if (ended) return
    ended = true
    document.removeEventListener("mousemove", move)
    document.removeEventListener("mouseup", up)
    document.removeEventListener("mouseout", leave)
    window.removeEventListener("blur", cancel)
    onUp?.(event)
    if (click && !moved) {
      onClick?.(event)
    }
  }
  const up = (event: MouseEvent) => finish(event, true)
  const cancel = () => finish(down, false)
  const leave = (event: MouseEvent) => {
    if (event.relatedTarget === null) finish(event, false)
  }

  document.addEventListener("mousemove", move)
  document.addEventListener("mouseup", up)
  if (stopOnLeave) {
    document.addEventListener("mouseout", leave)
    window.addEventListener("blur", cancel)
  }
  return cancel
}
