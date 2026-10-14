import { memo, type PointerEvent, useRef } from "react"
import { fromOKLCH, type OKLCH, toHex } from "../theme/colour"
import type { PaletteColor } from "./model"

const PAD = 14
// the chroma at the rim; a color past it sits on the rim
const RIM = 0.3
const LIMIT = 0.4

// CSS turns clockwise from the north, so the ring starts east and reverses
const ring = `conic-gradient(from 90deg, ${Array.from(
  { length: 25 },
  (_, i) => `oklch(0.7 0.14 ${(360 - i * 15) % 360}) ${i * 15}deg`,
).join(", ")})`

export interface DragHandlers {
  onSelect: (id: string) => void
  onDragStart: (id: string) => void
  onDrag: (id: string, change: Partial<OKLCH>) => void
  onDragEnd: () => void
  // the color under the mouse, or null once it leaves the dots
  onHover: (id: string | null) => void
}

interface PaletteWheelProps extends DragHandlers {
  // across, in pixels; the wheel grows with the pane, its dots don't
  size: number
  palette: PaletteColor[]
  anchorId: string
  followers: Set<string>
  tint: (color: PaletteColor) => string
}

/**
 * Hue and chroma of every palette color, with dashed lines from the anchor
 * to the colors that follow it. Drag a dot, or press empty space to move the
 * anchor there.
 */
// memoised: hovering the wheel or the preview re-renders the editor alone
export const PaletteWheel = memo(function PaletteWheel({
  size,
  palette,
  anchorId,
  followers,
  tint,
  onSelect,
  onDragStart,
  onDrag,
  onDragEnd,
  onHover,
}: PaletteWheelProps) {
  const dragging = useRef<string | null>(null)
  const pressed = useRef<DOMRect | null>(null)
  const center = size / 2
  const R = center - PAD
  // hue runs anticlockwise from the east, as on an OKLCH plot
  const place = ({ c, h }: OKLCH) => {
    const r = (Math.min(c, RIM) / RIM) * R
    const a = (h * Math.PI) / 180
    return { x: center + r * Math.cos(a), y: center - r * Math.sin(a) }
  }
  const anchor = palette.find(({ id }) => id === anchorId)
  const at = anchor ? place(anchor) : null

  const pointTo = (event: PointerEvent<SVGSVGElement>) => {
    // measured at the press, not per move: a drag restyles the preview, and
    // reading layout mid-drag forces that (~25 ms) to run inside the move
    pressed.current ??= event.currentTarget.getBoundingClientRect()
    const box = pressed.current
    const x = event.clientX - box.left - center
    const y = event.clientY - box.top - center
    return {
      // past the rim a drag carries on, up to the palette's limit
      c: Math.min(LIMIT, (Math.hypot(x, y) / R) * RIM),
      h: ((Math.atan2(-y, x) * 180) / Math.PI + 360) % 360,
    }
  }

  const start = (event: PointerEvent<SVGSVGElement>, id: string) => {
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    dragging.current = id
    onSelect(id)
    onDragStart(id)
  }

  const end = () => {
    if (dragging.current) onDragEnd()
    dragging.current = null
    pressed.current = null
  }

  // the anchor last, so it is drawn over the rest
  const ordered = [...palette].sort(
    (a, b) => Number(a.id === anchorId) - Number(b.id === anchorId),
  )
  const flip = at !== null && at.x > size - 96

  return (
    <div className="te-wheel" style={{ width: size, height: size }}>
      <div className="te-wheel-hues" style={{ background: ring, inset: PAD }} />
      <svg
        viewBox={`0 0 ${size} ${size}`}
        width={size}
        height={size}
        role="img"
        aria-label="Palette hue and chroma"
        onPointerDown={(event) => {
          if (event.button !== 0) return
          pressed.current = event.currentTarget.getBoundingClientRect()
          const target = (event.target as Element).closest("[data-id]")
          const id = target?.getAttribute("data-id") ?? anchorId
          start(event, id)
          if (!target) onDrag(id, pointTo(event))
        }}
        onPointerMove={(event) => {
          if (
            dragging.current &&
            event.currentTarget.hasPointerCapture(event.pointerId)
          )
            onDrag(dragging.current, pointTo(event))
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
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <circle
            key={f}
            cx={center}
            cy={center}
            r={R * f}
            className="te-wheel-grid"
          />
        ))}
        {[0, 60, 120, 180, 240, 300].map((h) => {
          const p = place({ l: 0, c: RIM, h })
          return (
            <line
              key={h}
              x1={center}
              y1={center}
              x2={p.x}
              y2={p.y}
              className="te-wheel-grid"
            />
          )
        })}
        {at &&
          palette
            .filter(({ id }) => followers.has(id))
            .map((color) => {
              const p = place(color)
              return (
                <line
                  key={color.id}
                  x1={at.x}
                  y1={at.y}
                  x2={p.x}
                  y2={p.y}
                  stroke={tint(color)}
                  className="te-wheel-link"
                />
              )
            })}
        {ordered.map((color) => {
          const p = place(color)
          const hex = toHex(fromOKLCH(color))
          const isAnchor = color.id === anchorId
          return (
            <g key={color.id} data-id={color.id} className="te-wheel-dot">
              <title>{`${color.name} ${hex}`}</title>
              {isAnchor && (
                <circle cx={p.x} cy={p.y} r={13} className="te-wheel-anchor" />
              )}
              {followers.has(color.id) && (
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={10}
                  fill="none"
                  stroke={tint(color)}
                  strokeDasharray="2 2"
                />
              )}
              <circle
                cx={p.x}
                cy={p.y}
                r={isAnchor ? 9 : 7}
                fill={hex}
                stroke="#0008"
              />
            </g>
          )
        })}
        {anchor && at && (
          <text
            x={at.x + (flip ? -16 : 16)}
            y={at.y + 4}
            textAnchor={flip ? "end" : "start"}
            className="te-wheel-label"
          >
            {anchor.name} {toHex(fromOKLCH(anchor))}
          </text>
        )}
      </svg>
    </div>
  )
})
