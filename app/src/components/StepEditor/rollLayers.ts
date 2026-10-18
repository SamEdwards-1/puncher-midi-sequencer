/**
 * The piano roll's dense layers drawn on canvas rather than as an SVG
 * element each (#337): the key rows, bands and grid lines; the notes with
 * their holds and ties; and the notes that stand out under the mouse or the
 * selection. `RollCanvas` gives each its own canvas, so a hover redraws the
 * highlights alone and an edit redraws the notes alone.
 *
 * Invariants:
 * - Pure drawing: every function takes the scene in CSS pixels and a
 *   context already scaled for the device's pixel ratio; none reads the DOM
 *   but `readRollPalette`.
 * - Drawn as `EnvelopeGraph`'s SVG draws the same layers (coordinates,
 *   corner radii, strokes, opacities), so the two are interchangeable; the
 *   SVG stays as the fallback where no 2D context can be had (jsdom,
 *   a lost context that never comes back).
 * - Whatever lies wholly outside the canvas is skipped, not drawn clipped.
 * - `layerKey` stands for everything a layer draws, so a render that rebuilds
 *   equal arrays redraws nothing.
 *
 * Where WASM and a worker were weighed for this, and why neither is used:
 * ROLL_CANVAS.md, beside this file.
 */

// === SCENE ===

/** A key's row across the roll. */
export interface RollRow {
  y: number
  height: number
  black: boolean
}

/** A note's bar as drawn, in its voice's colour. */
export interface RollBar {
  voice: number
  x: number
  y: number
  width: number
  height: number
}

/** A tie's slur, from a bar's end on to the next bar's start, or trailing. */
export interface RollTie {
  from: RollBar
  next: RollBar | undefined
}

/** The rows, step bands and grid lines: what only a zoom or resize moves. */
export interface GridLayer {
  rows: RollRow[]
  bands: { x: number; width: number }[]
  lines: { x: number; onBeat: boolean }[]
}

/** The notes and their articulations: what an edit changes. */
export interface NotesLayer {
  bars: RollBar[]
  holds: RollBar[]
  ties: RollTie[]
}

/**
 * The bars standing out: `pointed` filled in the text's colour, `lit`
 * outlined (a dot hovered in the lanes), `ringed` the selected dot's.
 */
export interface HighlightLayer {
  pointed: RollBar[]
  lit: RollBar[]
  ringed: RollBar[]
  /**
   * The holds and ties of the pointed and lit bars, drawn again over them,
   * as the SVG draws every articulation over every bar.
   */
  holds: RollBar[]
  ties: RollTie[]
}

// === PALETTE ===

/** The theme's colours the layers use, resolved from its CSS variables. */
export interface RollPalette {
  background: string
  white: string
  black: string
  band: string
  grid: string
  gridSecondary: string
  fg: string
  voices: string[]
}

export const VOICE_COLOURS = 4

/**
 * The palette as the element sees it. Canvas can't take `var(...)`, so the
 * variables are read once per theme; `RollCanvas` reads them again when the
 * root's theme attributes or inline style change.
 */
export const readRollPalette = (element: Element): RollPalette => {
  const style = getComputedStyle(element)
  const read = (name: string) => style.getPropertyValue(name).trim() || "#888"
  return {
    background: read("--midiseq-editor-background"),
    white: read("--midiseq-roll-white"),
    black: read("--midiseq-roll-black"),
    band: read("--midiseq-roll-band"),
    grid: read("--midiseq-editor-grid"),
    gridSecondary: read("--midiseq-editor-grid-secondary"),
    fg: read("--midiseq-fg"),
    voices: Array.from({ length: VOICE_COLOURS }, (_, voice) =>
      read(`--midiseq-voice-${voice}`),
    ),
  }
}

// === CULLING ===

/** Whether a span from `start`, `size` long, shows on a canvas `extent` long. */
const shows = (start: number, size: number, extent: number) =>
  start + size >= 0 && start <= extent

const barShows = (bar: RollBar, width: number, height: number, margin = 0) =>
  shows(bar.x - margin, bar.width + 2 * margin, width) &&
  shows(bar.y - margin, bar.height + 2 * margin, height)

// === DRAWING ===

/** Canvases are 2D contexts or the bits of one a test records. */
export type Context2D = Pick<
  CanvasRenderingContext2D,
  | "beginPath"
  | "bezierCurveTo"
  | "clearRect"
  | "fill"
  | "fillRect"
  | "lineTo"
  | "moveTo"
  | "rect"
  | "stroke"
  | "fillStyle"
  | "strokeStyle"
  | "lineWidth"
  | "lineCap"
  | "globalAlpha"
> & { roundRect?: CanvasRenderingContext2D["roundRect"] }

// `roundRect` is missing in older browsers; a square corner is near enough
const box = (
  context: Context2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) => {
  if (context.roundRect === undefined) {
    context.rect(x, y, width, height)
  } else {
    // SVG clamps rx to half the box, as roundRect does not
    context.roundRect(
      x,
      y,
      width,
      height,
      Math.max(0, Math.min(radius, width / 2, height / 2)),
    )
  }
}

/** The background, key rows, step bands and grid lines, bottom up. */
export const drawGrid = (
  context: Context2D,
  layer: GridLayer,
  palette: RollPalette,
  width: number,
  height: number,
) => {
  context.globalAlpha = 1
  context.fillStyle = palette.background
  context.fillRect(0, 0, width, height)
  for (const row of layer.rows) {
    if (shows(row.y, row.height, height)) {
      context.fillStyle = row.black ? palette.black : palette.white
      context.fillRect(0, row.y, width, row.height)
    }
  }
  context.fillStyle = palette.band
  for (const band of layer.bands) {
    if (band.width > 0 && shows(band.x, band.width, width)) {
      context.fillRect(band.x, 0, band.width, height)
    }
  }
  // one path per colour, beat lines over the rest as the SVG orders them
  // only by time; they never cross, so the order between them is unseen
  context.lineWidth = 1
  for (const onBeat of [false, true]) {
    context.beginPath()
    for (const line of layer.lines) {
      if (line.onBeat === onBeat && shows(line.x - 0.5, 1, width)) {
        context.moveTo(line.x, 0)
        context.lineTo(line.x, height)
      }
    }
    context.strokeStyle = onBeat ? palette.grid : palette.gridSecondary
    context.stroke()
  }
}

const voiceColour = (palette: RollPalette, voice: number) =>
  palette.voices[voice] ?? palette.fg

// a hold's hard stop across its square end; a tie's slur on to the next note
const drawArticulations = (
  context: Context2D,
  holds: RollBar[],
  ties: RollTie[],
  palette: RollPalette,
  width: number,
  height: number,
) => {
  context.globalAlpha = 1
  context.fillStyle = palette.fg
  for (const bar of holds) {
    if (barShows(bar, width, height, 1)) {
      const stop = Math.min(3, bar.width / 2)
      context.fillRect(
        bar.x + bar.width - stop,
        bar.y - 1,
        stop,
        bar.height + 2,
      )
    }
  }
  if (ties.length === 0) {
    return
  }
  context.beginPath()
  for (const { from, next } of ties) {
    const fromX = from.x + from.width
    const fromY = from.y + from.height / 2
    const endX = next === undefined ? fromX + 8 : next.x
    const endY = next === undefined ? fromY : next.y + next.height / 2
    if (!shows(Math.min(fromX, endX) - 4, Math.abs(endX - fromX) + 8, width)) {
      continue
    }
    const bend = Math.min(8, Math.max(4, Math.abs(endY - fromY) / 2))
    context.moveTo(fromX - 4, fromY)
    context.bezierCurveTo(
      fromX,
      fromY - bend,
      endX,
      endY - bend,
      endX + 4,
      endY,
    )
  }
  context.strokeStyle = palette.fg
  context.lineWidth = 1.5
  context.lineCap = "round"
  context.stroke()
}

/**
 * The notes, a voice's at a time in one path, then the holds' hard stops and
 * the ties' slurs over them. Bars of different voices that overlap are drawn
 * in voice order rather than the SVG's time order; which shows on top of the
 * other is the only difference.
 */
export const drawNotes = (
  context: Context2D,
  layer: NotesLayer,
  palette: RollPalette,
  width: number,
  height: number,
) => {
  context.clearRect(0, 0, width, height)
  context.globalAlpha = 1
  const voices = new Map<number, RollBar[]>()
  for (const bar of layer.bars) {
    if (barShows(bar, width, height)) {
      const shown = voices.get(bar.voice)
      if (shown === undefined) {
        voices.set(bar.voice, [bar])
      } else {
        shown.push(bar)
      }
    }
  }
  for (const [voice, bars] of [...voices].sort(([a], [b]) => a - b)) {
    context.beginPath()
    for (const bar of bars) {
      box(context, bar.x, bar.y, bar.width, bar.height, 2)
    }
    context.fillStyle = voiceColour(palette, voice)
    context.fill()
  }

  drawArticulations(context, layer.holds, layer.ties, palette, width, height)
}

/** The bars pointed at, lit from the lanes, and the selected dot's rings. */
export const drawHighlights = (
  context: Context2D,
  layer: HighlightLayer,
  palette: RollPalette,
  width: number,
  height: number,
) => {
  context.clearRect(0, 0, width, height)
  context.lineWidth = 1
  for (const bar of layer.lit) {
    if (barShows(bar, width, height, 1)) {
      context.globalAlpha = 1
      context.beginPath()
      box(context, bar.x, bar.y, bar.width, bar.height, 2)
      context.fillStyle = voiceColour(palette, bar.voice)
      context.fill()
      context.globalAlpha = 0.75
      context.strokeStyle = palette.fg
      context.stroke()
    }
  }
  context.globalAlpha = 1
  for (const bar of layer.pointed) {
    if (barShows(bar, width, height)) {
      context.beginPath()
      box(context, bar.x, bar.y, bar.width, bar.height, 2)
      context.fillStyle = palette.fg
      context.fill()
    }
  }
  drawArticulations(context, layer.holds, layer.ties, palette, width, height)
  for (const bar of layer.ringed) {
    if (!barShows(bar, width, height, 4)) {
      continue
    }
    // an edge that reads on a light roll, then the white ring the dot has
    context.globalAlpha = 0.5
    context.lineWidth = 1
    context.strokeStyle = palette.fg
    context.beginPath()
    box(context, bar.x - 3, bar.y - 3, bar.width + 6, bar.height + 6, 4)
    context.stroke()
    context.globalAlpha = 1
    context.lineWidth = 1.5
    context.strokeStyle = "#fff"
    context.beginPath()
    box(context, bar.x - 1.5, bar.y - 1.5, bar.width + 3, bar.height + 3, 3)
    context.stroke()
  }
  context.globalAlpha = 1
}

// === CHANGE DETECTION ===

/**
 * A hash of the numbers a layer is drawn from (FNV-1a over their float64
 * bits), so a render that rebuilds the layer's arrays with the same values
 * gives the same key and redraws nothing. Linear in the notes, and far
 * cheaper than drawing them; a collision only costs a missed redraw until
 * the next change.
 */
export const layerKey = (values: Iterable<number>): string => {
  const scratch = new DataView(new ArrayBuffer(8))
  let hash = 0x811c9dc5
  let count = 0
  for (const value of values) {
    scratch.setFloat64(0, value)
    for (let byte = 0; byte < 8; byte++) {
      hash = Math.imul(hash ^ scratch.getUint8(byte), 0x01000193)
    }
    count++
  }
  return `${count}:${(hash >>> 0).toString(36)}`
}

function* barNumbers(bars: RollBar[]) {
  for (const bar of bars) {
    yield bar.voice
    yield bar.x
    yield bar.y
    yield bar.width
    yield bar.height
  }
}

export function* gridNumbers(layer: GridLayer) {
  for (const row of layer.rows) {
    yield row.y
    yield row.height
    yield Number(row.black)
  }
  yield Number.NaN
  for (const band of layer.bands) {
    yield band.x
    yield band.width
  }
  yield Number.NaN
  for (const line of layer.lines) {
    yield line.x
    yield Number(line.onBeat)
  }
}

export function* notesNumbers(layer: NotesLayer) {
  yield* barNumbers(layer.bars)
  yield Number.NaN
  yield* barNumbers(layer.holds)
  yield Number.NaN
  for (const { from, next } of layer.ties) {
    yield* barNumbers(next === undefined ? [from] : [from, next])
    yield Number.NaN
  }
}

export function* highlightNumbers(layer: HighlightLayer) {
  yield* barNumbers(layer.pointed)
  yield Number.NaN
  yield* barNumbers(layer.lit)
  yield Number.NaN
  yield* barNumbers(layer.ringed)
  yield Number.NaN
  yield* notesNumbers({ bars: [], holds: layer.holds, ties: layer.ties })
}
