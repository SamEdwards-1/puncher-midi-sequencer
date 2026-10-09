import {
  RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"
import { flushSync } from "react-dom"
import { GRAPH_HEIGHT } from "./EnvelopeGraph"

/**
 * The column the step editor scrolls in: the element that scrolls, and how
 * tall its view is under the grid at its smallest, which is as tall as the
 * lanes and the roll can grow.
 *
 * `editors` is the block under the grid, from its actions down, and
 * `onEditorsHeight` is told how tall it is with the roll at its own height,
 * for the grid to start no taller than leaves it all in view.
 * `onTimelineTop` is told how far below their top the lanes start, for the
 * grid to give way to them where they and the roll don't fit under it.
 * `layer` is the grid's height at the column's top: the editors are measured
 * again when it moves them.
 */
export interface Column {
  scroller: RefObject<HTMLElement | null>
  view: number
  editors?: RefObject<HTMLElement | null>
  onEditorsHeight?: (height: number) => void
  onTimelineTop?: (top: number) => void
  layer?: number
  /** the roll's smallest, where it is not its own height: a phone's */
  minGraph?: number
}

/**
 * How tall the envelope graph is drawn: its own height until the editor is
 * all in view, then as much taller as keeps the editor's bottom at the
 * window's, until the editor fills the view.
 *
 * `room` is how far below the editor's top the window's bottom is, `rest`
 * how tall the editor is less its graph, `view` the column's, and `min`
 * the graph's smallest. It comes to whole pixels, so a scroll of less than
 * one leaves the graph as it is.
 */
export const graphHeightFor = ({
  room,
  rest,
  view,
  min = GRAPH_HEIGHT,
}: {
  room: number
  rest: number
  view: number
  min?: number
}) => Math.max(min, Math.round(Math.min(room, view) - rest))

/**
 * The graph's height for the editor in `editor` — the lanes over the roll,
 * down to the roll's end — kept up as the column scrolls and whenever the
 * editor, or anything above it, changes or moves.
 */
export const useGraphHeight = (
  editor: RefObject<HTMLElement | null>,
  column: Column | undefined,
) => {
  const [height, setHeight] = useState(GRAPH_HEIGHT)
  // the height last drawn, taken off the editor's to leave the rest of it
  const drawn = useRef(height)
  const scroller = column?.scroller
  const editors = column?.editors
  const onEditorsHeight = column?.onEditorsHeight
  const onTimelineTop = column?.onTimelineTop
  const view = column?.view ?? 0
  const min = column?.minGraph

  const measure = useCallback(() => {
    const box = editor.current?.getBoundingClientRect()
    const bottom = scroller?.current?.getBoundingClientRect().bottom
    if (box === undefined || bottom === undefined) {
      return GRAPH_HEIGHT
    }
    return graphHeightFor({
      room: bottom - box.top,
      rest: box.height - drawn.current,
      view,
      min,
    })
  }, [editor, scroller, view, min])

  // How tall the editors under the grid are with the graph at its own
  // height: from their top to the editor's bottom, less the graph's growth;
  // and how far down them the editor starts.
  const report = useCallback(() => {
    const box = editor.current?.getBoundingClientRect()
    const top = editors?.current?.getBoundingClientRect().top
    if (box === undefined || top === undefined) {
      return
    }
    onEditorsHeight?.(
      Math.ceil(box.bottom - top - (drawn.current - GRAPH_HEIGHT)),
    )
    onTimelineTop?.(Math.round(box.top - top))
  }, [editor, editors, onEditorsHeight, onTimelineTop])

  // after every render, for whatever it has moved or resized
  useLayoutEffect(() => {
    drawn.current = height
    report()
    const next = measure()
    if (next !== height) {
      setHeight(next)
    }
  })

  // The editors resizing — the step editor folded, a lane opened — moves
  // the editor without drawing it again, so they are watched for it.
  useEffect(() => {
    const watched = [editors?.current, editor.current].filter(
      (element) => element != null,
    )
    if (watched.length === 0 || typeof ResizeObserver === "undefined") {
      return
    }
    const observer = new ResizeObserver(() => {
      report()
      const next = measure()
      if (next !== drawn.current) {
        setHeight(next)
      }
    })
    for (const element of watched) {
      observer.observe(element)
    }
    return () => observer.disconnect()
  }, [editor, editors, measure, report])

  // As the column scrolls, drawn in the same frame, so the editor's bottom
  // never lifts off the window's.
  useEffect(() => {
    const element = scroller?.current
    if (!element) {
      return
    }
    const onScroll = () => {
      const next = measure()
      if (next !== drawn.current) {
        flushSync(() => setHeight(next))
      }
    }
    element.addEventListener("scroll", onScroll, { passive: true })
    return () => element.removeEventListener("scroll", onScroll)
  }, [scroller, measure])

  return height
}
