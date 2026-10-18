import {
  FC,
  RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"
import {
  Context2D,
  drawGrid,
  drawHighlights,
  drawNotes,
  GridLayer,
  gridNumbers,
  HighlightLayer,
  highlightNumbers,
  layerKey,
  NotesLayer,
  notesNumbers,
  RollPalette,
  readRollPalette,
} from "./rollLayers"

/**
 * The piano roll's dense layers on three stacked canvases (#337), under the
 * SVG that keeps the envelope, its focusable points, the sounding notes and
 * the playhead. Each canvas is drawn again only when what it shows changes:
 * the grid on a zoom, resize or theme; the notes on an edit; the highlights
 * on a hover or selection. It draws nothing while `onscreen` is false and
 * catches up on coming back.
 *
 * The canvases are presentation only (`aria-hidden`, no pointer events):
 * pointing and hit-testing stay with the SVG over them, which reads the
 * same bars, so editing, menus and keyboard access don't change.
 *
 * `onSupport` says whether a 2D context could be had. Where it can't (jsdom,
 * a context lost and never restored), the caller draws these layers as SVG
 * instead; the canvases then stay blank.
 */
export const RollCanvas: FC<{
  width: number
  height: number
  grid: GridLayer
  notes: NotesLayer
  highlights: HighlightLayer
  onscreen?: boolean
  onSupport?: (supported: boolean) => void
}> = ({
  width,
  height,
  grid,
  notes,
  highlights,
  onscreen = true,
  onSupport,
}) => {
  const frame = useRef<HTMLDivElement>(null)
  const gridCanvas = useRef<HTMLCanvasElement>(null)
  const notesCanvas = useRef<HTMLCanvasElement>(null)
  const highlightCanvas = useRef<HTMLCanvasElement>(null)
  const ratio = useDevicePixelRatio()
  // bumped when a lost context comes back, which hands back blank canvases
  const [restored, setRestored] = useState(0)
  const supported = useContextLoss(
    [gridCanvas, notesCanvas, highlightCanvas],
    () => setRestored((count) => count + 1),
  )
  const palette = usePalette(frame, supported)
  useEffect(() => onSupport?.(supported), [supported, onSupport])

  // the key each canvas was last drawn from; emptied by a change of size,
  // pixel ratio, theme or context, which wipes or invalidates every canvas
  const drawn = useRef({ grid: "", notes: "", highlights: "" })
  const surface = `${width}x${height}@${ratio}#${restored}`
  const lastSurface = useRef("")
  const lastPalette = useRef<RollPalette | null>(null)

  useLayoutEffect(() => {
    if (!onscreen || palette === null || !supported) {
      return
    }
    if (surface !== lastSurface.current || palette !== lastPalette.current) {
      lastSurface.current = surface
      lastPalette.current = palette
      drawn.current = { grid: "", notes: "", highlights: "" }
    }
    const layers: [
      RefObject<HTMLCanvasElement | null>,
      "grid" | "notes" | "highlights",
      string,
      (context: Context2D, palette: RollPalette) => void,
    ][] = [
      [
        gridCanvas,
        "grid",
        layerKey(gridNumbers(grid)),
        (context, palette) => drawGrid(context, grid, palette, width, height),
      ],
      [
        notesCanvas,
        "notes",
        layerKey(notesNumbers(notes)),
        (context, palette) => drawNotes(context, notes, palette, width, height),
      ],
      [
        highlightCanvas,
        "highlights",
        layerKey(highlightNumbers(highlights)),
        (context, palette) =>
          drawHighlights(context, highlights, palette, width, height),
      ],
    ]
    for (const [canvas, name, key, draw] of layers) {
      const element = canvas.current
      if (element === null || key === drawn.current[name]) {
        continue
      }
      const context = element.getContext("2d")
      if (context === null) {
        continue
      }
      const pixelWidth = Math.round(width * ratio)
      const pixelHeight = Math.round(height * ratio)
      // resizing clears the canvas and makes it anew, so only when it must
      if (element.width !== pixelWidth || element.height !== pixelHeight) {
        element.width = pixelWidth
        element.height = pixelHeight
      }
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
      draw(context, palette)
      drawn.current[name] = key
    }
  })

  const style = { width, height }
  return (
    <div
      ref={frame}
      aria-hidden
      data-roll-canvas={supported ? "canvas" : "fallback"}
      className="pointer-events-none absolute top-0 left-0"
      style={style}
    >
      {[gridCanvas, notesCanvas, highlightCanvas].map((canvas, index) => (
        <canvas
          // biome-ignore lint/suspicious/noArrayIndexKey: the layers are fixed, bottom up
          key={index}
          ref={canvas}
          data-roll-layer={["grid", "notes", "highlights"][index]}
          className="absolute top-0 left-0 block"
          style={style}
        />
      ))}
    </div>
  )
}

// === HOOKS ===

/**
 * The device's pixel ratio, kept up as the window moves to another screen or
 * the page is zoomed, which a `resolution` query matching the current ratio
 * stops matching.
 */
const useDevicePixelRatio = () => {
  const [ratio, setRatio] = useState(() => window.devicePixelRatio || 1)
  useEffect(() => {
    if (typeof window.matchMedia !== "function") {
      return
    }
    const query = window.matchMedia(`(resolution: ${ratio}dppx)`)
    const change = () => setRatio(window.devicePixelRatio || 1)
    query.addEventListener?.("change", change)
    return () => query.removeEventListener?.("change", change)
  }, [ratio])
  return ratio
}

// the attributes a theme change touches: ThemeProvider swaps data-theme on
// the root, and a ThemeScope (the theme editor's live preview) sets
// variables in the inline style of an element above the roll
const THEME_ATTRIBUTES = ["data-theme", "data-theme-kind", "style", "class"]

/**
 * The theme's colours, read again whenever the theme changes: on any of the
 * roll's ancestors, not just the root, as a scope's variables override the
 * root's for the roll beneath it.
 *
 * Only while `enabled`, i.e. the canvases have contexts: on the SVG fallback
 * (jsdom, a lost context) nothing is drawn, so nothing reads styles or
 * watches ancestors, which in jsdom means a style recalculation after every
 * attribute change above the roll. Enabled again, it reads afresh.
 */
const usePalette = (frame: RefObject<HTMLElement | null>, enabled: boolean) => {
  const [palette, setPalette] = useState<RollPalette | null>(null)
  useLayoutEffect(() => {
    const element = frame.current
    if (element === null || !enabled) {
      return
    }
    // an ancestor's style or class changing for something else (a resize, a
    // drag) reads the same colours, which mustn't redraw every layer
    const read = () => {
      const next = readRollPalette(element)
      setPalette((last) =>
        last !== null && JSON.stringify(last) === JSON.stringify(next)
          ? last
          : next,
      )
    }
    read()
    if (typeof MutationObserver === "undefined") {
      return
    }
    const observer = new MutationObserver(read)
    for (
      let ancestor = element.parentElement;
      ancestor !== null;
      ancestor = ancestor.parentElement
    ) {
      observer.observe(ancestor, {
        attributes: true,
        attributeFilter: THEME_ATTRIBUTES,
      })
    }
    return () => observer.disconnect()
  }, [frame, enabled])
  return palette
}

/**
 * Whether the canvases have 2D contexts, false while any is lost. A lost
 * context's canvas is blank until the browser restores it, so the caller
 * shows its SVG fallback meanwhile, and `onRestore` asks for a redraw.
 */
const useContextLoss = (
  canvases: RefObject<HTMLCanvasElement | null>[],
  onRestore: () => void,
) => {
  const [supported, setSupported] = useState(false)
  const restore = useRef(onRestore)
  restore.current = onRestore
  // biome-ignore lint/correctness/useExhaustiveDependencies: the refs are fixed for the component's life
  useLayoutEffect(() => {
    const elements = canvases.flatMap(({ current }) =>
      current === null ? [] : [current],
    )
    const lost = new Set<HTMLCanvasElement>()
    const available = () =>
      lost.size === 0 &&
      elements.length === canvases.length &&
      elements.every((element) => element.getContext("2d") !== null)
    setSupported(available())
    const onLost = (event: Event) => {
      // without preventDefault the browser never restores it
      event.preventDefault()
      lost.add(event.target as HTMLCanvasElement)
      setSupported(false)
    }
    const onRestored = (event: Event) => {
      lost.delete(event.target as HTMLCanvasElement)
      if (lost.size === 0) {
        setSupported(available())
        restore.current()
      }
    }
    for (const element of elements) {
      element.addEventListener("contextlost", onLost)
      element.addEventListener("contextrestored", onRestored)
    }
    return () => {
      for (const element of elements) {
        element.removeEventListener("contextlost", onLost)
        element.removeEventListener("contextrestored", onRestored)
      }
    }
  }, [])
  return supported
}
