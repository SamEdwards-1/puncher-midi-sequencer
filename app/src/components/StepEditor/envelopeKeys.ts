import {
  ENVELOPE_MAX_VALUE,
  EnvelopePointJSON,
  EnvelopeShape,
  insertPoint,
  movePoint,
  removePoint,
  valueAt,
} from "@midiseq/core"

/**
 * The CC roll's keyboard model (#299), after the WAI-ARIA APG listbox
 * (https://www.w3.org/WAI/ARIA/apg/patterns/listbox/), laid out across time
 * as a horizontal one: the points are its options and one of them is active.
 * Pure, so the roll only has to commit what it returns.
 *
 *   Left / Right        the previous or next point; Home / End the first or last
 *   Shift + Left/Right  the active point to the previous or next grid line
 *   Up / Down           its value by 1, or a modulated setting's next value
 *   PageUp / PageDown   its value by 10, or four of a setting's values
 *   Insert or I         a point on the line at the next free grid line
 *   Delete / Backspace  the active point gone
 *   Enter, Shift+F10 or the context-menu key   the point's options
 *
 * The keys are listed for users in site/content/docs/envelopes.md and
 * shortcuts.md; change them together.
 */

// how far PageUp and PageDown take a plain CC's value, and a modulated one
// through its setting's values
const PAGE_VALUE = 10
const PAGE_STOPS = 4
// times this close are the same grid line
const EPSILON = 1e-9

export interface EnvelopeKeyContext {
  // as fractions of the step, in time order
  points: EnvelopePointJSON[]
  active: number | null
  // the grid's lines across the step, from gridTimes
  grid: number[]
  shape: EnvelopeShape
  // where a point is added with none active: the first line in view
  viewStart: number
  // the CCs a modulated setting's values sit at, empty for a plain CC
  stops: number[]
  // the value a point added to an empty envelope starts at
  emptyValue: number
}

export type EnvelopeKeyResult =
  | { kind: "select"; index: number }
  // `nudge`: one of a run of edits to the active point, undone as one
  | {
      kind: "edit"
      points: EnvelopePointJSON[]
      index: number | null
      nudge: boolean
    }
  | { kind: "open"; index: number }

export interface KeyLike {
  key: string
  shiftKey: boolean
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
}

// a value stepped `by` places through a modulated setting's values, or by
// `by` itself for a plain CC
const stepValue = (value: number, by: number, stops: number[]) => {
  if (stops.length === 0) {
    return Math.min(ENVELOPE_MAX_VALUE, Math.max(0, value + by))
  }
  const sorted = [...stops].sort((a, b) => a - b)
  // the stop the value plays as: the nearest
  const at = sorted.reduce(
    (nearest, cc, index) =>
      Math.abs(cc - value) < Math.abs(sorted[nearest] - value)
        ? index
        : nearest,
    0,
  )
  return sorted[Math.min(sorted.length - 1, Math.max(0, at + by))]
}

/** What a key does to the envelope, or null when the roll leaves it be. */
export const envelopeKey = (
  event: KeyLike,
  context: EnvelopeKeyContext,
): EnvelopeKeyResult | null => {
  const { points, active, grid, shape, stops } = context
  if (event.ctrlKey || event.metaKey || event.altKey) {
    return null
  }
  const last = points.length - 1
  const current = active === null ? undefined : points[active]

  switch (event.key) {
    case "ArrowLeft":
    case "ArrowRight": {
      const forward = event.key === "ArrowRight"
      if (event.shiftKey) {
        if (active === null || current === undefined) {
          return null
        }
        const line = forward
          ? grid.find((time) => time > current.time + EPSILON)
          : [...grid].reverse().find((time) => time < current.time - EPSILON)
        if (line === undefined) {
          return null
        }
        return {
          kind: "edit",
          points: movePoint(points, active, line, current.value),
          index: active,
          nudge: true,
        }
      }
      if (points.length === 0) {
        return null
      }
      if (active === null) {
        return { kind: "select", index: forward ? 0 : last }
      }
      return {
        kind: "select",
        index: Math.min(last, Math.max(0, active + (forward ? 1 : -1))),
      }
    }
    case "Home":
    case "End":
      return points.length === 0
        ? null
        : { kind: "select", index: event.key === "Home" ? 0 : last }
    case "ArrowUp":
    case "ArrowDown":
    case "PageUp":
    case "PageDown": {
      if (active === null || current === undefined) {
        return null
      }
      const up = event.key === "ArrowUp" || event.key === "PageUp"
      const page = event.key.startsWith("Page")
      const by =
        (up ? 1 : -1) *
        (page ? (stops.length > 0 ? PAGE_STOPS : PAGE_VALUE) : 1)
      return {
        kind: "edit",
        points: movePoint(
          points,
          active,
          current.time,
          stepValue(current.value, by, stops),
        ),
        index: active,
        nudge: true,
      }
    }
    case "Insert":
    case "i":
    case "I": {
      const after = current?.time
      const taken = (time: number) =>
        points.some((point) => Math.abs(point.time - time) < EPSILON)
      const time = grid.find(
        (line) =>
          (after === undefined
            ? line >= context.viewStart - EPSILON
            : line > after + EPSILON) && !taken(line),
      )
      if (time === undefined) {
        return null
      }
      const value = valueAt(points, time, shape) ?? context.emptyValue
      const next = insertPoint(points, { time, value })
      return {
        kind: "edit",
        points: next,
        index: next.findIndex((point) => Math.abs(point.time - time) < EPSILON),
        nudge: false,
      }
    }
    case "Delete":
    case "Backspace": {
      if (active === null) {
        return null
      }
      const next = removePoint(points, active)
      return {
        kind: "edit",
        points: next,
        index: next.length === 0 ? null : Math.max(0, active - 1),
        nudge: false,
      }
    }
    case "Enter":
    case "ContextMenu":
      return active === null ? null : { kind: "open", index: active }
    case "F10":
      return event.shiftKey && active !== null
        ? { kind: "open", index: active }
        : null
    default:
      return null
  }
}
