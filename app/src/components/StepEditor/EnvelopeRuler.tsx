import ArrowExpandHorizontalIcon from "mdi-react/ArrowExpandHorizontalIcon"
import MagnifyMinusOutlineIcon from "mdi-react/MagnifyMinusOutlineIcon"
import MagnifyPlusOutlineIcon from "mdi-react/MagnifyPlusOutlineIcon"
import {
  FC,
  KeyboardEvent,
  MouseEvent as ReactMouseEvent,
  ReactNode,
  useState,
} from "react"
import { createPortal } from "react-dom"
import { useFormat, useLocalization } from "../../localize/useLocalization"
import { IconButton } from "../ui/Button"
import { cn } from "../ui/cn"
import { Plot, toX, View, WHOLE_STEP } from "./envelopeGeometry"
import { observeDrag } from "./observeDrag"
import {
  moveRulerDrag,
  positionLabel,
  rulerMarks,
  scrollTo,
  startRulerDrag,
  zoomAround,
  zoomedIn,
} from "./rulerView"

export const RULER_HEIGHT = 20

// an arrow key scrolls the view by this much of itself
const ARROW_SCROLL = 1 / 8

/**
 * Where on the step the graph is looking, in bars, beats and sixteenths —
 * and, as Live's ruler is, the handle that zooms and scrolls it. Press and
 * drag: up zooms in and down out, around the place pressed, and left and
 * right scroll — one or the other at a time, changing over when the drag
 * turns. The
 * pointer hides while it drags, as the view is what moves, and a rule
 * through the roll marks the time it was pressed on. A click without a drag
 * centres the view there, so a single pointer can scroll (WCAG 2.5.7); the
 * zoom is RulerZoom's buttons.
 *
 * From the keyboard it is an APG slider (https://www.w3.org/WAI/ARIA/apg/
 * patterns/slider/) whose value is how far along the step the view has
 * scrolled: arrows a little, PageUp/PageDown a view's length, Home/End to
 * either end, and + / - / 0 zoom in, out and to fit (#299). The keys are
 * listed in site/content/docs/envelopes.md and shortcuts.md.
 *
 * Anything else it carries — the MIDI import's range, say — goes in
 * `children`, drawn on top in an svg of its own, and takes its own presses:
 * a sibling of the slider rather than inside it, as a slider's contents are
 * hidden from a screen reader and the range's handles are sliders too.
 */
export const EnvelopeRuler: FC<{
  plot: Plot
  stepBeats: number
  // the time pressed on, as a fraction of the step, while a drag lasts
  mark: number | null
  onView: (view: View) => void
  onMark: (time: number | null) => void
  height?: number
  beatsPerBar?: number
  children?: ReactNode
}> = ({
  plot,
  stepBeats,
  mark,
  onView,
  onMark,
  height = RULER_HEIGHT,
  beatsPerBar = 4,
  children,
}) => {
  const localized = useLocalization()
  const format = useFormat()
  const [zooming, setZooming] = useState(false)
  const view = plot.view ?? WHOLE_STEP
  const length = view.end - view.start
  const across = plot.width - 2 * plot.pad
  const { every, marks } = rulerMarks(view, stepBeats, across, beatsPerBar)
  const at = (beat: number) => toX(plot, beat / stepBeats)

  const onMouseDown = (event: ReactMouseEvent<SVGSVGElement>) => {
    if (event.button !== 0) {
      return
    }
    event.preventDefault()
    const down = event.nativeEvent
    const left = event.currentTarget.getBoundingClientRect().left
    const anchor = Math.min(
      1,
      Math.max(0, (down.clientX - left - plot.pad) / across),
    )
    setZooming(true)
    let drag = startRulerDrag(view, anchor)
    onMark(drag.time)
    let last = { x: 0, y: 0 }
    observeDrag(down, {
      onMove: (_, delta) => {
        drag = moveRulerDrag(
          drag,
          { x: delta.x - last.x, y: delta.y - last.y },
          across,
          stepBeats,
        )
        last = delta
        onView(drag.view)
      },
      onUp: () => {
        setZooming(false)
        onMark(null)
      },
      onClick: () => onView(scrollTo(view, drag.time - length / 2)),
    })
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) {
      // Ctrl + = and Ctrl + - are the browser's own zoom
      return
    }
    const next = ((): View | null => {
      switch (event.key) {
        case "ArrowLeft":
        case "ArrowDown":
          return scrollTo(view, view.start - length * ARROW_SCROLL)
        case "ArrowRight":
        case "ArrowUp":
          return scrollTo(view, view.start + length * ARROW_SCROLL)
        case "PageDown":
          return scrollTo(view, view.start - length)
        case "PageUp":
          return scrollTo(view, view.start + length)
        case "Home":
          return scrollTo(view, 0)
        case "End":
          return scrollTo(view, 1)
        case "+":
        case "=":
          return zoomAround(view, 0.5, stepBeats)
        case "-":
        case "_":
          return zoomAround(view, 2, stepBeats)
        case "0":
          return WHOLE_STEP
        default:
          return null
      }
    })()
    if (next === null) {
      return
    }
    // the arrows are the app's dot keys too
    event.preventDefault()
    event.stopPropagation()
    onView(next)
  }

  const scrollable = 1 - length
  return (
    <div className="relative">
      <div
        role="slider"
        tabIndex={0}
        aria-label={localized["sequencer-envelope-ruler"]}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={
          scrollable < 1e-9 ? 0 : Math.round((view.start / scrollable) * 100)
        }
        aria-valuetext={format("sequencer-envelope-ruler-view", {
          from: positionLabel(view.start * stepBeats, beatsPerBar),
          to: positionLabel(view.end * stepBeats, beatsPerBar),
        })}
        className="rounded-sm outline-hidden focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-solid focus-visible:outline-theme"
        onKeyDown={onKeyDown}
      >
        <svg
          data-view={`${view.start}-${view.end}`}
          width={plot.width}
          height={height}
          className="block cursor-zoom-in select-none"
          onMouseDown={onMouseDown}
        >
          <title>{localized["sequencer-envelope-ruler-hint"]}</title>
          <rect
            width={plot.width}
            height={height}
            fill="var(--midiseq-ruler-background)"
          />
          {marks.map(({ beat }) => (
            <line
              key={`half-${beat}`}
              x1={at(beat + every / 2)}
              x2={at(beat + every / 2)}
              y1={height - 4}
              y2={height}
              stroke="var(--midiseq-editor-grid)"
            />
          ))}
          {marks.map(({ beat, label }) => (
            <g key={beat} data-mark={label}>
              <line
                x1={at(beat)}
                x2={at(beat)}
                y1={height - 9}
                y2={height}
                stroke="var(--midiseq-fg-tertiary)"
              />
              <text
                x={at(beat) + 3}
                y={10}
                fontSize={10}
                fill="var(--midiseq-ruler-label)"
                fontFamily="var(--midiseq-mono-font)"
              >
                {label}
              </text>
            </g>
          ))}
          {mark !== null && (
            <line
              x1={toX(plot, mark)}
              x2={toX(plot, mark)}
              y1={0}
              y2={height}
              stroke="var(--midiseq-fg)"
            />
          )}
        </svg>
      </div>
      {children !== undefined && (
        // the mouse goes through to the ruler but where a child is drawn
        <svg
          // a layer, not a graphic: what it carries names itself
          role="none"
          data-ruler-children
          width={plot.width}
          height={height}
          className="pointer-events-none absolute top-0 left-0 block select-none"
        >
          <g pointerEvents="visiblePainted">{children}</g>
        </svg>
      )}
      {/* over everything while dragging, so no other cursor shows through */}
      {zooming &&
        createPortal(
          <div className="fixed inset-0 z-50 cursor-none" />,
          document.body,
        )}
    </div>
  )
}

/**
 * Zoom out, in and to fit, for a hand that can't drag the ruler (WCAG
 * 2.5.7). Small, to sit beside the ruler, and spaced so that each still has
 * a 24 pixel target to itself (2.5.8).
 */
export const RulerZoom: FC<{
  view: View
  stepBeats: number
  onView: (view: View) => void
  className?: string
}> = ({ view, stepBeats, onView, className }) => {
  const localized = useLocalization()
  const whole = view.start <= 1e-9 && view.end >= 1 - 1e-9
  const buttons = [
    {
      label: localized["sequencer-zoom-out"],
      icon: <MagnifyMinusOutlineIcon size={14} />,
      disabled: whole,
      next: () => zoomAround(view, 2, stepBeats),
    },
    {
      label: localized["sequencer-zoom-in"],
      icon: <MagnifyPlusOutlineIcon size={14} />,
      disabled: zoomedIn(view, stepBeats),
      next: () => zoomAround(view, 0.5, stepBeats),
    },
    {
      label: localized["sequencer-zoom-fit"],
      icon: <ArrowExpandHorizontalIcon size={14} />,
      disabled: whole,
      next: () => WHOLE_STEP,
    },
  ]
  return (
    <div data-ruler-zoom className={cn("flex items-center gap-1", className)}>
      {buttons.map(({ label, icon, disabled, next }) => (
        <IconButton
          key={label}
          bare
          className="h-5 w-5"
          aria-label={label}
          title={label}
          disabled={disabled}
          onClick={() => onView(next())}
        >
          {icon}
        </IconButton>
      ))}
    </div>
  )
}
