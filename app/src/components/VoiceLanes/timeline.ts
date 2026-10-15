import { CSSProperties } from "react"
import { ROLL_PAD } from "../StepEditor/rollGrid"

/**
 * A voice's dots laid out against the piano roll, as the lanes show them
 * while the open voice is expanded: each time the voice comes to a dot
 * during the step, at that time, its pattern repeating as often as it comes
 * round. The roll's own times (0 at the step's start, 1 at its end) place
 * them, through the stretch of the step the roll is zoomed in on.
 */

/** One time the voice comes to a dot during the step. */
export interface TimelineSlot {
  /** its place among the step's, from 0 */
  slot: number
  dot: number
  /** from the step's start (0) to its end (1) */
  start: number
  /** where the next one starts; the last runs on as long as a dot lasts */
  end: number
  /** a later pass over a dot the step has already come to */
  repeat: boolean
}

export interface Timeline {
  slots: TimelineSlot[]
  /** the slots the pattern comes round again at, each pass's first after the first pass */
  seams: number[]
}

/**
 * The step's dots for a voice. `visits` are the times the engine has it come
 * to each (a preview's dots), which hold whatever its pace, the step's and
 * Sync Voices make of them; null where it has none to give, as for a voice
 * switched off, and they are worked out from the step's start instead: from
 * `firstDot`, one every `dotLength` (a fraction of the step), round the
 * pattern's `patternLength`. A voice whose pace is longer than the step
 * comes to no dot at all on most steps, which is an empty list, not null.
 */
export const voiceTimeline = (
  visits: readonly { dot: number; start: number }[] | null,
  {
    firstDot,
    patternLength,
    dotLength,
  }: { firstDot: number; patternLength: number; dotLength: number },
): Timeline => {
  const times =
    visits ??
    Array.from(
      { length: Math.max(1, Math.ceil(1 / dotLength - 1e-9)) },
      (_, index) => ({
        dot: (firstDot + index) % Math.max(1, patternLength),
        start: index * dotLength,
      }),
    )
  const seen = new Set<number>()
  const seams: number[] = []
  const slots = times.map(({ dot, start }, slot): TimelineSlot => {
    const next = times[slot + 1]
    // round again: back to the pattern's first dot, or one as early, as a
    // pattern shortened under the voice carries on from within it
    if (slot > 0 && dot <= times[slot - 1].dot) {
      seams.push(slot)
    }
    const repeat = seen.has(dot)
    seen.add(dot)
    return {
      slot,
      dot,
      start,
      end: next === undefined ? start + dotLength : next.start,
      repeat,
    }
  })
  return { slots, seams }
}

// The custom properties the lanes are given, by TimelineView, for the
// stretch of the step the roll is zoomed in on: where it starts and how long
// it is, as fractions of the step. Unset, the whole step.
export const VIEW_START = "--timeline-start"
export const VIEW_LENGTH = "--timeline-length"

// The plot between its pads, as the roll's runs, in a row as wide as the
// roll's; percentages are of the row's width.
const ACROSS = `(100% - ${2 * ROLL_PAD}px)`

/** Where `time` is across a row laid out against the roll, as a CSS length. */
export const timeX = (time: number) =>
  `(${ROLL_PAD}px + (${time} - var(${VIEW_START}, 0)) / var(${VIEW_LENGTH}, 1) * ${ACROSS})`

/** How wide `length` of the step is, as a CSS length. */
export const timeWidth = (length: number) =>
  `(${length} / var(${VIEW_LENGTH}, 1) * ${ACROSS})`

// The dots at each size, as wide as their slot leaves them room for, no
// wider than in the open voice's sixteen columns and no narrower than can
// still be seen and pointed at.
const SIZES = {
  big: { most: 36, gap: 4, least: 6 },
  pip: { most: 12, gap: 2, least: 4 },
} as const

/** A dot's diameter in its slot, as a CSS length. */
export const slotDiameter = (
  { start, end }: Pick<TimelineSlot, "start" | "end">,
  size: keyof typeof SIZES,
) => {
  const { most, gap, least } = SIZES[size]
  return `max(${least}px, min(${most}px, ${timeWidth(end - start)} - ${gap}px))`
}

/**
 * Where a slot's dot is drawn: centred on its time, as the note it plays
 * starts there in the roll, as wide as slotDiameter, the height of its row.
 * Centred rather than started at the time, so the dot's middle, which is
 * what a hold's bridge and a tie's slur leave from, is the note-on point.
 * The first slot's dot therefore reaches left of the plot; see
 * TimelineRow's clip margin.
 */
export const slotStyle = (
  slot: Pick<TimelineSlot, "start" | "end">,
  size: keyof typeof SIZES,
): CSSProperties => ({
  left: `calc(${timeX(slot.start)} - ${slotDiameter(slot, size)} / 2)`,
  width: `calc(${slotDiameter(slot, size)})`,
})

/** The middle of a slot's dot, as a CSS length, for what joins it to the next. */
export const slotMiddle = (slot: Pick<TimelineSlot, "start" | "end">) =>
  timeX(slot.start)

/**
 * Halfway across the gap between a slot's dot and the one before it, as a
 * CSS length: where a seam goes, clear of both dots and the rings round
 * them.
 */
export const gapBefore = (
  before: Pick<TimelineSlot, "start" | "end">,
  slot: Pick<TimelineSlot, "start" | "end">,
  size: keyof typeof SIZES,
) =>
  `((${timeX(before.start)} + ${slotDiameter(before, size)} / 2 + ${timeX(slot.start)} - ${slotDiameter(slot, size)} / 2) / 2)`
