import { gridTimes } from "@midiseq/core"
import { View } from "./envelopeGeometry"

// The closest a view comes in: an eighth of a beat across the graph, six of
// the slots the engine reads an envelope on.
const MIN_VIEW_BEATS = 1 / 8
// dragging this far up doubles the zoom, and this far down halves it
const PIXELS_PER_DOUBLING = 60

export interface ZoomDrag {
  // where the ruler was pressed, and where the mouse is now, as fractions
  // of the graph's width
  anchor: number
  at: number
  // how far the mouse has gone up (negative) or down since
  dy: number
  stepBeats: number
}

/**
 * The view a drag on the ruler leaves, as in Live: up zooms in and down
 * out, around the time that was under the mouse when it went down, and that
 * time follows the mouse left and right, so the roll pans with it. Never
 * further out than the whole step.
 */
export const zoomView = (
  from: View,
  { anchor, at, dy, stepBeats }: ZoomDrag,
): View => {
  const length = from.end - from.start
  const anchorTime = from.start + anchor * length
  const shortest = Math.min(1, MIN_VIEW_BEATS / stepBeats)
  const next = Math.min(
    1,
    Math.max(shortest, length * 2 ** (dy / PIXELS_PER_DOUBLING)),
  )
  const start = Math.min(1 - next, Math.max(0, anchorTime - at * next))
  return { start, end: start + next }
}

/**
 * The view zoomed by `factor` around its middle — a half in, a double out —
 * no closer than a drag can take it and never past the whole step. The
 * ruler's buttons and keys, for a hand that can't drag (WCAG 2.5.7).
 */
export const zoomAround = (
  view: View,
  factor: number,
  stepBeats: number,
): View => {
  const length = view.end - view.start
  const middle = view.start + length / 2
  const next = Math.min(
    1,
    Math.max(Math.min(1, MIN_VIEW_BEATS / stepBeats), length * factor),
  )
  const start = Math.min(1 - next, Math.max(0, middle - next / 2))
  return { start, end: start + next }
}

/** The view moved along the step to start at `start`, its length kept. */
export const scrollTo = (view: View, start: number): View => {
  const length = view.end - view.start
  const at = Math.min(1 - length, Math.max(0, start))
  return { start: at, end: at + length }
}

/** Whether the view is as close as it comes. */
export const zoomedIn = (view: View, stepBeats: number) =>
  view.end - view.start <= Math.min(1, MIN_VIEW_BEATS / stepBeats) + 1e-9

// a drag heading the other way has to go this far before it changes over
const SWITCH_PIXELS = 8

/**
 * A drag on the ruler under way. It moves on one axis at a time — up and
 * down zoom, sideways scrolls — and changes over when the mouse clearly
 * heads the other way, so a hand that wanders a little never zooms while it
 * scrolls, but can turn from one to the other without letting go.
 */
export interface RulerDrag {
  view: View
  // the time pressed on, and where across the graph it sits now
  time: number
  at: number
  axis: "x" | "y" | null
  // how far the mouse has gone since the axis was last weighed
  pending: { x: number; y: number }
}

export const startRulerDrag = (view: View, at: number): RulerDrag => ({
  view,
  time: view.start + at * (view.end - view.start),
  at,
  axis: null,
  pending: { x: 0, y: 0 },
})

/** The drag after the mouse moves by `move` pixels. */
export const moveRulerDrag = (
  drag: RulerDrag,
  move: { x: number; y: number },
  across: number,
  stepBeats: number,
): RulerDrag => {
  let pending = { x: drag.pending.x + move.x, y: drag.pending.y + move.y }
  let axis = drag.axis
  if (axis === null || Math.hypot(pending.x, pending.y) >= SWITCH_PIXELS) {
    axis = Math.abs(pending.x) > Math.abs(pending.y) ? "x" : "y"
    pending = { x: 0, y: 0 }
  }
  const view = zoomView(drag.view, {
    anchor: drag.at,
    at: axis === "x" ? drag.at + move.x / across : drag.at,
    dy: axis === "y" ? move.y : 0,
    stepBeats,
  })
  return {
    view,
    time: drag.time,
    // measured again, so a scroll held at the step's edge turns back at once
    at: (drag.time - view.start) / (view.end - view.start),
    axis,
    pending,
  }
}

// labels on the ruler are at least this far apart
export const MIN_LABEL_GAP = 44

// The spacings a ruler labels at, in beats: sixteenths, eighths and beats,
// two beats where a bar has an even number, then bars, doubling.
const labelBeats = (beatsPerBar: number) => [
  0.25,
  0.5,
  1,
  ...(beatsPerBar > 2 && beatsPerBar % 2 === 0 ? [2] : []),
  ...Array.from({ length: 10 }, (_, power) => beatsPerBar * 2 ** power),
]

export interface RulerMark {
  // beats from the step's start
  beat: number
  label: string
}

/**
 * Where a position falls, counted as Live counts: bar, beat and sixteenth
 * from 1, with a bar or beat on its own as just that. A bar is four beats
 * unless it says otherwise.
 */
export const positionLabel = (beat: number, beatsPerBar = 4): string => {
  const sixteenths = Math.round(beat * 4)
  const perBar = Math.max(1, Math.round(beatsPerBar * 4))
  const bar = Math.floor(sixteenths / perBar) + 1
  const inBar = Math.floor((sixteenths % perBar) / 4) + 1
  const sixteenth = (sixteenths % 4) + 1
  if (sixteenths % perBar === 0) {
    return String(bar)
  }
  if (sixteenths % 4 === 0) {
    return `${bar}.${inBar}`
  }
  return `${bar}.${inBar}.${sixteenth}`
}

/**
 * The labelled positions a ruler shows across a view: as close together as
 * leaves room for their labels, on sixteenths, beats or bars.
 */
export const rulerMarks = (
  view: View,
  stepBeats: number,
  pixels: number,
  beatsPerBar = 4,
): { every: number; marks: RulerMark[] } => {
  const from = view.start * stepBeats
  const to = view.end * stepBeats
  const perBeat = pixels / (to - from)
  const spacings = labelBeats(beatsPerBar)
  const every =
    spacings.find((beats) => beats * perBeat >= MIN_LABEL_GAP) ??
    spacings[spacings.length - 1]
  const marks: RulerMark[] = []
  for (
    let beat = Math.ceil(from / every - 1e-9) * every;
    beat <= to + 1e-9;
    beat += every
  ) {
    marks.push({ beat, label: positionLabel(beat, beatsPerBar) })
  }
  return { every, marks }
}

// a band of the roll is at least this wide before it shades alone
const MIN_BAND_WIDTH = 80
// the lengths the roll's bands take, in beats: a beat's parts, then bars
const BAND_BEATS = [0.25, 0.5, 1, 4, 8, 16, 32, 64]

/**
 * How long each of the roll's alternating bands is, in beats, as in Live:
 * the shortest that is still wide enough to read as a column, so zoomed out
 * the roll shades by the bar and zoomed in by the beat or its parts.
 */
export const bandBeats = (
  view: View,
  stepBeats: number,
  pixels: number,
): number => {
  const perBeat = pixels / ((view.end - view.start) * stepBeats)
  return (
    BAND_BEATS.find((beats) => beats * perBeat >= MIN_BAND_WIDTH) ??
    BAND_BEATS[BAND_BEATS.length - 1]
  )
}

// grid lines closer than this are left out, though points still snap to them
const MIN_LINE_GAP = 4

/** What the roll shades and rules down its columns, as fractions of the step. */
export interface RollColumns {
  // every other band, shaded; the ones between are left clear
  bands: { from: number; to: number }[]
  // the lines across it, and whether each falls on a beat, which is ruled
  // brighter than one between beats
  lines: { time: number; onBeat: boolean }[]
}

/**
 * The roll's columns at a zoom, `across` pixels wide between its pads:
 * bands shaded by the bar, the beat or its parts (see bandBeats), and lines
 * as close as the grid allows, failing that on the beats, failing that on
 * the bars. The voice lanes laid out against the roll draw the same, so
 * their columns carry on up from its.
 */
export const rollColumns = (
  view: View,
  stepBeats: number,
  gridBeats: number,
  across: number,
): RollColumns => {
  const viewLength = view.end - view.start
  const lineGap = (beats: number) => (beats / stepBeats / viewLength) * across
  const times = gridTimes(
    stepBeats,
    lineGap(gridBeats) >= MIN_LINE_GAP
      ? gridBeats
      : lineGap(1) >= MIN_LINE_GAP
        ? 1
        : 4,
  )
  const onBeat = (time: number) =>
    Math.abs(time * stepBeats - Math.round(time * stepBeats)) < 1e-6
  const band = bandBeats(view, stepBeats, across)
  const bands = Array.from(
    { length: Math.ceil(stepBeats / band - 1e-9) },
    (_, index) => index,
  )
    .filter((index) => index % 2 === 1)
    .map((index) => ({
      from: (index * band) / stepBeats,
      to: Math.min(1, ((index + 1) * band) / stepBeats),
    }))
  return { bands, lines: times.map((time) => ({ time, onBeat: onBeat(time) })) }
}
