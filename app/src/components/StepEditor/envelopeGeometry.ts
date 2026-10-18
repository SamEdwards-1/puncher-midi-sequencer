import {
  ENVELOPE_MAX_VALUE,
  EnvelopePointJSON,
  EnvelopeShape,
  envelopeShape,
  ModulationTarget,
  ModulationValue,
  modulationOf,
  modulationValueAt,
  movedScale,
  PatchJSON,
  ScaleFit,
  StepIndex,
  stepCount,
  VoiceIndex,
  VoiceSetting,
  voicedNote,
} from "@midiseq/core"

/** The stretch of the step on show, as fractions of it. */
export interface View {
  start: number
  end: number
}

export const WHOLE_STEP: View = { start: 0, end: 1 }

/**
 * Where the envelope is drawn: the step — or the part of it zoomed in on —
 * runs left to right and the CC value bottom to top, inset by `pad` so a
 * point at an edge is whole and can be grabbed.
 */
export interface Plot {
  width: number
  height: number
  pad: number
  view?: View
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value))

export const toX = ({ width, pad, view = WHOLE_STEP }: Plot, time: number) =>
  pad + ((time - view.start) / (view.end - view.start)) * (width - 2 * pad)

export const toY = ({ height, pad }: Plot, value: number) =>
  pad + (1 - value / ENVELOPE_MAX_VALUE) * (height - 2 * pad)

export const timeAtX = ({ width, pad, view = WHOLE_STEP }: Plot, x: number) =>
  clamp(
    view.start + ((x - pad) / (width - 2 * pad)) * (view.end - view.start),
    0,
    1,
  )

export const valueAtY = ({ height, pad }: Plot, y: number) =>
  clamp(
    (1 - (y - pad) / (height - 2 * pad)) * ENVELOPE_MAX_VALUE,
    0,
    ENVELOPE_MAX_VALUE,
  )

// === CULLING ===
// Points are sorted by time (EnvelopeJSON's invariant), so those near a time
// are one run, found by binary search: hit tests and handles cost what lies
// near the pointer or on show, not the envelope's size (#103). Every hit test
// below scans its candidates in the order the full scan did, with the same
// `<=`, so the later of two equally near still wins.

// the first index whose time is at least `time`, or past it with `after`
const searchTime = (
  points: EnvelopePointJSON[],
  time: number,
  after: boolean,
): number => {
  let low = 0
  let high = points.length
  while (low < high) {
    const middle = (low + high) >> 1
    const at = points[middle].time
    if (at < time || (after && at === time)) {
      low = middle + 1
    } else {
      high = middle
    }
  }
  return low
}

/**
 * The points with times in [from, to], as indexes [first, end). A run of
 * points at one time is in or out whole, as all of it shares that time.
 */
export const pointsWithin = (
  points: EnvelopePointJSON[],
  from: number,
  to: number,
): [number, number] => [
  searchTime(points, from, false),
  searchTime(points, to, true),
]

/**
 * How long a time `pixels` across spans, a hair over so a point exactly
 * that far off isn't lost to rounding; unbounded on a plot with no width.
 */
export const timeAcross = (
  { width, pad, view = WHOLE_STEP }: Plot,
  pixels: number,
): number => {
  const span = width - 2 * pad
  return span > 0
    ? (pixels / span) * (view.end - view.start) * (1 + 1e-9) + 1e-12
    : Number.POSITIVE_INFINITY
}

// The times within `pixels` of x, unclamped, as points past a shortened
// step's end lie beyond 1. A plot with no width has no time under x, so
// every time is a candidate and the pixel distances alone decide.
const timesNear = (plot: Plot, x: number, pixels: number): [number, number] => {
  const { width, pad, view = WHOLE_STEP } = plot
  const span = width - 2 * pad
  if (!(span > 0)) {
    return [Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY]
  }
  const time = view.start + ((x - pad) / span) * (view.end - view.start)
  const reach = timeAcross(plot, pixels)
  return [time - reach, time + reach]
}

// === HIT TESTING ===

/**
 * Each segment of the line with a time in [from, to], by `index` as
 * moveSegment counts them: -1 before the first point, the last index after
 * the last. Ramped: the flat stretch into the first point, the lines between
 * points, and the flat stretch out of the last. Stepped, each point's value
 * runs flat to the next point's time instead (or the step's end), and the
 * rises between are left to the points at either end of them. Visited in
 * index order without building the segments, as a pointer move runs this.
 */
const eachSegment = (
  points: EnvelopePointJSON[],
  shape: EnvelopeShape,
  from: number,
  to: number,
  visit: (
    index: number,
    fromTime: number,
    fromValue: number,
    toTime: number,
    toValue: number,
  ) => void,
) => {
  const count = points.length
  if (count === 0) {
    return
  }
  const first = points[0]
  const last = points[count - 1]
  if (first.time > 0) {
    visit(-1, 0, first.value, first.time, first.value)
  }
  const [low, high] = pointsWithin(points, from, to)
  // a segment reaches into [from, to] when it starts by `to` (index below
  // `high`) and ends from `from` on (the point after it at or past `low`)
  if (shape === "steps") {
    for (let index = Math.max(0, low - 1); index < high; index++) {
      const point = points[index]
      const end = points[index + 1]?.time ?? 1
      if (end > point.time) {
        visit(index, point.time, point.value, end, point.value)
      }
    }
    return
  }
  for (
    let index = Math.max(0, low - 1);
    index < Math.min(count - 1, high);
    index++
  ) {
    const point = points[index]
    const next = points[index + 1]
    visit(index, point.time, point.value, next.time, next.value)
  }
  if (last.time < 1) {
    visit(count - 1, last.time, last.value, 1, last.value)
  }
}

const distanceToLine = (
  x: number,
  y: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
) => {
  const dx = x2 - x1
  const dy = y2 - y1
  const lengthSquared = dx * dx + dy * dy
  const along =
    lengthSquared === 0
      ? 0
      : clamp(((x - x1) * dx + (y - y1) * dy) / lengthSquared, 0, 1)
  return Math.hypot(x - (x1 + along * dx), y - (y1 + along * dy))
}

/**
 * The point under (x, y), if one is within `radius`. Where points overlap,
 * the later one wins, as it is drawn on top.
 */
export const hitPoint = (
  points: EnvelopePointJSON[],
  plot: Plot,
  x: number,
  y: number,
  radius = 7,
): number | null => {
  const [low, high] = pointsWithin(points, ...timesNear(plot, x, radius))
  let found: number | null = null
  let nearest = radius
  for (let index = low; index < high; index++) {
    const point = points[index]
    const distance = Math.hypot(
      toX(plot, point.time) - x,
      toY(plot, point.value) - y,
    )
    if (distance <= nearest) {
      nearest = distance
      found = index
    }
  }
  return found
}

/**
 * The vertex of the line as drawn under (x, y), if one is within `radius`,
 * by the point it belongs to. Stepped, a jump's other end is a vertex too:
 * one of the `stepCorners`. Points are tried before corners, as drawn.
 */
export const hitVertex = (
  points: EnvelopePointJSON[],
  plot: Plot,
  x: number,
  y: number,
  shape: EnvelopeShape = "ramps",
  radius = 7,
): number | null => {
  const [low, high] = pointsWithin(points, ...timesNear(plot, x, radius))
  let found: number | null = null
  let nearest = radius
  const tryVertex = (vertexTime: number, value: number, index: number) => {
    const distance = Math.hypot(toX(plot, vertexTime) - x, toY(plot, value) - y)
    if (distance <= nearest) {
      nearest = distance
      found = index
    }
  }
  for (let index = low; index < high; index++) {
    tryVertex(points[index].time, points[index].value, index)
  }
  if (shape === "steps") {
    for (const corner of stepCorners(points, low, high)) {
      tryVertex(corner.time, corner.value, corner.index)
    }
  }
  return found
}

// The segment of the line under (x, y), if one is within `tolerance`.
export const hitSegment = (
  points: EnvelopePointJSON[],
  plot: Plot,
  x: number,
  y: number,
  shape: EnvelopeShape = "ramps",
  tolerance = 5,
): number | null => {
  const [from, to] = timesNear(plot, x, tolerance)
  let found: number | null = null
  let nearest = tolerance
  eachSegment(
    points,
    shape,
    from,
    to,
    (index, fromTime, fromValue, toTime, toValue) => {
      const distance = distanceToLine(
        x,
        y,
        toX(plot, fromTime),
        toY(plot, fromValue),
        toX(plot, toTime),
        toY(plot, toValue),
      )
      if (distance <= nearest) {
        nearest = distance
        found = index
      }
    },
  )
  return found
}

/** A note's bar in the piano roll, where it is drawn. */
export interface Bar {
  x: number
  y: number
  width: number
  height: number
}

/**
 * The bar under (x, y), if one is. A bar narrower or shorter than `least`
 * reaches out to that much across, so a short note on a crowded roll can
 * still be pointed at. Where bars overlap under the point the later one
 * wins, as it is drawn on top; failing any under it, the nearest reaching it.
 */
export const hitBar = (
  bars: Bar[],
  x: number,
  y: number,
  least = 6,
): number | null => {
  let found: number | null = null
  let nearest = Number.POSITIVE_INFINITY
  bars.forEach((bar, index) => {
    // how far the point lies off the bar, sideways and up or down
    const offX = Math.max(bar.x - x, x - (bar.x + bar.width), 0)
    const offY = Math.max(bar.y - y, y - (bar.y + bar.height), 0)
    if (
      offX > Math.max(0, (least - bar.width) / 2) ||
      offY > Math.max(0, (least - bar.height) / 2)
    ) {
      return
    }
    const distance = Math.hypot(offX, offY)
    if (distance <= nearest) {
      nearest = distance
      found = index
    }
  })
  return found
}

// hundredths of a pixel are plenty, and keep float noise out of the path
const px = (value: number) => Math.round(value * 100) / 100

/**
 * Where a stepped line turns to rise or fall: at each point's time, at the
 * value held before it. Shown as handles in their own right, as Live shows
 * both ends of a jump, though only the point after it moves. Each belongs
 * to the point whose value it is held at, `index`, as the flat stretch
 * between them does. Only the corners at the points in [from, end), with a
 * range (see pointsWithin).
 */
export const stepCorners = (
  points: EnvelopePointJSON[],
  from = 0,
  end = points.length,
): (EnvelopePointJSON & { index: number })[] => {
  const corners: (EnvelopePointJSON & { index: number })[] = []
  for (let index = Math.max(1, from); index < end; index++) {
    const before = points[index - 1]
    if (points[index].value !== before.value) {
      corners.push({
        time: points[index].time,
        value: before.value,
        index: index - 1,
      })
    }
  }
  return corners
}

/**
 * The line across the whole step and the shading under it, as SVG paths, from
 * one pass over the points: the area is the line closed along the bottom.
 * See linePath and areaPath.
 */
export const envelopePaths = (
  points: EnvelopePointJSON[],
  plot: Plot,
  shape: EnvelopeShape = "ramps",
): { line: string; area: string } => {
  if (points.length === 0) {
    return { line: "", area: "" }
  }
  const line = lineOf(points, plot, shape)
  const bottom = px(toY(plot, 0))
  return {
    line,
    area: `${line} L${px(toX(plot, 1))},${bottom} L${px(toX(plot, 0))},${bottom} Z`,
  }
}

// The line across the whole step, flat before the first point and after the
// last, as an SVG path; stepped, flat from each point to the next and then
// straight up or down.
export const linePath = (
  points: EnvelopePointJSON[],
  plot: Plot,
  shape: EnvelopeShape = "ramps",
): string => envelopePaths(points, plot, shape).line

// The line closed along the bottom, to shade what lies under it.
export const areaPath = (
  points: EnvelopePointJSON[],
  plot: Plot,
  shape: EnvelopeShape = "ramps",
): string => envelopePaths(points, plot, shape).area

const lineOf = (
  points: EnvelopePointJSON[],
  plot: Plot,
  shape: EnvelopeShape,
): string => {
  const first = points[0]
  const last = points[points.length - 1]
  const corners = [
    { time: 0, value: first.value },
    ...(shape === "steps"
      ? points.flatMap((point, index) =>
          index === 0
            ? [point]
            : [{ time: point.time, value: points[index - 1].value }, point],
        )
      : points),
    { time: 1, value: last.value },
  ]
  return corners
    .map(
      (point, index) =>
        `${index === 0 ? "M" : "L"}${px(toX(plot, point.time))},${px(toY(plot, point.value))}`,
    )
    .join(" ")
}

// The grid cell a time falls in, on lines from gridTimes.
export const cellAt = (grid: number[], time: number): number => {
  for (let index = grid.length - 2; index >= 0; index--) {
    if (time >= grid[index]) {
      return index
    }
  }
  return 0
}

/**
 * The values a step modulates a setting to: those its envelope moves it to —
 * every one between the envelope's points, where they ramp — each once. None
 * where the step leaves the setting its own.
 */
const stepModulates = (
  patch: PatchJSON,
  index: StepIndex,
  target: ModulationTarget,
): ModulationValue[] => {
  const modulation = modulationOf(patch, target)
  const envelope =
    modulation === undefined
      ? undefined
      : patch.steps[index].envelopes.find(({ cc }) => cc === modulation.cc)
  if (
    modulation === undefined ||
    envelope === undefined ||
    envelope.points.length === 0
  ) {
    return []
  }
  // as the engine reads the envelope: a whole CC value at a time
  const ccs = envelope.points.map(({ value }) => Math.round(value))
  const low = Math.min(...ccs)
  const reached =
    envelopeShape(envelope) === "steps"
      ? ccs
      : Array.from(
          { length: Math.max(...ccs) - low + 1 },
          (_, offset) => low + offset,
        )
  const values = new Map(
    reached.map((cc) => {
      const value = modulationValueAt(modulation, cc)
      return [JSON.stringify(value), value]
    }),
  )
  return [...values.values()]
}

// what a step modulates a setting to, or failing that, the setting's own
const orOwn = <T>(reached: T[], own: T): T[] =>
  reached.length === 0 ? [own] : reached

// the notes of a step the voices can play, as far as the note limit goes,
// or the furthest limit the step modulates it to
const playable = (patch: PatchJSON, index: StepIndex) => {
  const limits = orOwn(
    stepModulates(patch, index, {
      kind: "sequencer",
      setting: "maxNotesPerStep",
    }) as number[],
    patch.maxNotesPerStep,
  )
  return [...patch.steps[index].notes]
    .sort((a, b) => a - b)
    .slice(0, Math.max(...limits))
}

/**
 * The keys a step's notes sound on, as far as the note limit goes: as each
 * playing voice plays them, moved by its transpose, and Transpose's while
 * that is on, then fitted to the scale as its fit says — or by every
 * transpose, fit, scale and note limit the step modulates them to.
 * Transpose is on as its button is, `transposing`, but where the step has
 * an envelope for it. With no voice playing, the notes as they are.
 */
const stepKeys = (
  patch: PatchJSON,
  index: StepIndex,
  transposing: boolean,
): number[] => {
  const notes = playable(patch, index)
  // the voices on somewhere in the step, as its envelopes switch them
  const playing = patch.voices.flatMap((voice, at) =>
    orOwn(
      stepModulates(patch, index, {
        kind: "voice",
        voice: at as VoiceIndex,
        setting: "enabled",
      }) as boolean[],
      voice.enabled,
    ).includes(true)
      ? [at as VoiceIndex]
      : [],
  )
  if (notes.length === 0 || playing.length === 0) {
    return notes
  }
  // what Transpose adds on the step: nothing while it is off
  const on = orOwn(
    stepModulates(patch, index, {
      kind: "action",
      setting: "transpose",
    }) as boolean[],
    transposing,
  )
  const amounts = orOwn(
    stepModulates(patch, index, {
      kind: "sequencer",
      setting: "transposeAmt",
    }) as number[],
    patch.transposeAmt,
  )
  const added = [...new Set(on.flatMap((each) => (each ? amounts : [0])))]
  // a scale a modulation moves to, as the engine takes it up
  const tonics = orOwn(
    stepModulates(patch, index, { kind: "sequencer", setting: "tonic" }) as (
      | number
      | undefined
    )[],
    patch.scale?.tonic,
  )
  const names = orOwn(
    stepModulates(patch, index, { kind: "sequencer", setting: "scale" }) as (
      | string
      | null
      | undefined
    )[],
    patch.scale?.name,
  )
  const scales = tonics.flatMap((tonic) =>
    names.map((name) => movedScale(patch.scale, tonic, name)),
  )
  return playing.flatMap((voice) => {
    const reached = (setting: VoiceSetting) =>
      stepModulates(patch, index, { kind: "voice", voice, setting })
    const transposes = orOwn(
      reached("transposeAmt") as number[],
      patch.voices[voice].transposeAmt,
    )
    const fits = orOwn(
      reached("transposeFit") as ScaleFit[],
      patch.voices[voice].transposeFit,
    )
    return notes.flatMap((note) =>
      transposes.flatMap((transpose) =>
        added.flatMap((more) =>
          fits.flatMap((fit) =>
            scales.flatMap(
              (scale) => voicedNote(scale, note, transpose + more, fit) ?? [],
            ),
          ),
        ),
      ),
    )
  })
}

/**
 * Every key the grid's notes sound on: each step's, as far as the note
 * limit goes, as its playing voices play them — moved by their transposes,
 * and Transpose's while it is on (see stepKeys), and fitted to the scale as
 * their fits say, as the step modulates them. Taken across all the steps
 * rather than the one on show, so the piano roll holds still from step to
 * step, and moves only when a note, a transpose or a fit takes it somewhere
 * new.
 */
export const patchNoteKeys = (
  patch: PatchJSON,
  transposing = false,
): number[] => {
  const keys = new Set(
    patch.steps
      .slice(0, stepCount(patch.size))
      .flatMap((_, index) => stepKeys(patch, index, transposing)),
  )
  return [...keys].sort((a, b) => a - b)
}

/**
 * The piano roll's rows, top to bottom: every key from the lowest to the
 * highest the grid plays, or collapsed, only the keys it plays. With nothing
 * played, collapsing leaves the whole range. `shown` are the keys of the
 * notes the roll draws, which always have rows: a round played live, or a
 * picture from before an edit while the new one is made, can sound where
 * the grid as it is now doesn't reach.
 */
export const pianoRows = (
  patch: PatchJSON,
  collapsed: boolean,
  {
    transposing = false,
    shown = [],
  }: { transposing?: boolean; shown?: readonly number[] } = {},
): number[] => {
  const played = [
    ...new Set([...patchNoteKeys(patch, transposing), ...shown]),
  ].sort((a, b) => a - b)
  if (collapsed && played.length > 0) {
    return played.reverse()
  }
  const { low, high } = keyRange(played)
  return Array.from({ length: high - low + 1 }, (_, offset) => high - offset)
}

/**
 * The keys the piano roll shows: exactly the lowest to the highest of
 * `notes`, so its bottom row is the lowest note anything plays and its top
 * row the highest. With no notes, the octave around middle C.
 */
export const keyRange = (notes: number[]): { low: number; high: number } =>
  notes.length === 0
    ? { low: 54, high: 66 }
    : { low: Math.min(...notes), high: Math.max(...notes) }

const BLACK_KEYS = new Set([1, 3, 6, 8, 10])

export const isBlackKey = (note: number) => BLACK_KEYS.has(note % 12)
