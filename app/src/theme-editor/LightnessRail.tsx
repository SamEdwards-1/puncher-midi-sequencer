import { memo, type PointerEvent, useRef } from "react"
import { fromOKLCH, toHex } from "../theme/colour"
import type { PaletteColor } from "./model"
import type { DragHandlers } from "./PaletteWheel"

const PAD = 10
const LANES = 3

interface LightnessRailProps extends DragHandlers {
  // as tall as the wheel beside it
  height: number
  palette: PaletteColor[]
  anchorId: string
  followers: Set<string>
}

/**
 * Every palette color up a lightness scale, beside the wheel. Drag a dot to
 * change its lightness and its followers' with it; press the rail to move
 * the anchor there.
 */
// memoised: hovering the wheel or the preview re-renders the editor alone
export const LightnessRail = memo(function LightnessRail({
  height,
  palette,
  anchorId,
  followers,
  onSelect,
  onDragStart,
  onDrag,
  onDragEnd,
  onHover,
}: LightnessRailProps) {
  const dragging = useRef<string | null>(null)
  const pressed = useRef<DOMRect | null>(null)
  const anchor = palette.find(({ id }) => id === anchorId)
  // dots go across lanes by lightness, so near-equal ones stay apart
  const lane = new Map(
    [...palette].sort((a, b) => a.l - b.l).map(({ id }, i) => [id, i % LANES]),
  )
  const lightnessAt = (event: PointerEvent<HTMLDivElement>) => {
    // measured at the press, not per move: a drag restyles the preview, and
    // reading layout mid-drag forces that (~25 ms) to run inside the move
    pressed.current ??= event.currentTarget.getBoundingClientRect()
    const box = pressed.current
    const y = (event.clientY - box.top - PAD) / (box.height - PAD * 2)
    return 1 - Math.min(1, Math.max(0, y))
  }
  const end = () => {
    if (dragging.current) onDragEnd()
    dragging.current = null
    pressed.current = null
  }
  const nudge = (by: number) => {
    if (!anchor) return
    onDragStart(anchor.id)
    onDrag(anchor.id, { l: Math.min(1, Math.max(0, anchor.l + by)) })
    onDragEnd()
  }

  return (
    <div
      className="te-rail"
      style={{ height }}
      role="slider"
      tabIndex={0}
      aria-label="Anchor lightness"
      aria-orientation="vertical"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={anchor ? Math.round(anchor.l * 100) : 0}
      aria-valuetext={
        anchor ? `${anchor.name} ${Math.round(anchor.l * 100)}%` : ""
      }
      onKeyDown={(event) => {
        const by = event.shiftKey ? 0.1 : 0.01
        if (event.key === "ArrowUp" || event.key === "ArrowRight") nudge(by)
        else if (event.key === "ArrowDown" || event.key === "ArrowLeft")
          nudge(-by)
        else return
        event.preventDefault()
      }}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        const target = (event.target as Element).closest("[data-id]")
        const id = target?.getAttribute("data-id") ?? anchorId
        event.preventDefault()
        event.currentTarget.focus()
        event.currentTarget.setPointerCapture(event.pointerId)
        pressed.current = event.currentTarget.getBoundingClientRect()
        dragging.current = id
        onSelect(id)
        onDragStart(id)
        if (!target) onDrag(id, { l: lightnessAt(event) })
      }}
      onPointerMove={(event) => {
        if (
          dragging.current &&
          event.currentTarget.hasPointerCapture(event.pointerId)
        )
          onDrag(dragging.current, { l: lightnessAt(event) })
        else
          onHover(
            (event.target as Element)
              .closest("[data-id]")
              ?.getAttribute("data-id") ?? null,
          )
      }}
      onPointerLeave={() => {
        if (!dragging.current) onHover(null)
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
    >
      <div className="te-rail-track" style={{ top: PAD, bottom: PAD }} />
      {palette.map((color) => (
        <div
          key={color.id}
          data-id={color.id}
          className="te-rail-dot"
          data-anchor={color.id === anchorId || undefined}
          data-follower={followers.has(color.id) || undefined}
          title={`${color.name} · L ${Math.round(color.l * 100)}%`}
          style={{
            top: PAD + (1 - color.l) * (height - PAD * 2),
            left: 12 + (lane.get(color.id) ?? 0) * 14,
            background: toHex(fromOKLCH(color)),
          }}
        />
      ))}
    </div>
  )
})
