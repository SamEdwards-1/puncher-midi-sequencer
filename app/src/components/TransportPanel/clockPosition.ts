/**
 * The clock's bar math, in one place: a position in quarter notes as
 * bars.beats.sixteenths, one-based and unpadded ("25.3.1"), the way Live
 * and REAPER write their arrangement position (#458). The standalone clock
 * and the plug-in's host clock both read through it, so they stay one clock.
 *
 * `beatsPerBar` is the one thing a time signature changes (#457): it counts
 * quarter notes per bar and defaults to 4/4. A sixteenth is always a quarter
 * of a quarter note here; a signature on an eighth-note beat is #457's to
 * place, not decided by this function.
 */
export interface ClockPosition {
  bar: number
  beat: number
  sixteenth: number
}

export const SIXTEENTHS_PER_QUARTER = 4

// Absorbs float error so a position a hair under a boundary (97.99999999)
// reads as the boundary, as the host's own display does.
const EPSILON = 1e-8

export const clockPosition = (
  quarterNotes: number,
  beatsPerBar = 4,
): ClockPosition => {
  // Before the song starts (a count-in) the clock holds at 1.1.1.
  const sixteenths = Math.floor(
    Math.max(0, quarterNotes) * SIXTEENTHS_PER_QUARTER + EPSILON,
  )
  const beats = Math.floor(sixteenths / SIXTEENTHS_PER_QUARTER)
  return {
    bar: Math.floor(beats / beatsPerBar) + 1,
    beat: (beats % beatsPerBar) + 1,
    sixteenth: (sixteenths % SIXTEENTHS_PER_QUARTER) + 1,
  }
}

export const formatClockPosition = ({ bar, beat, sixteenth }: ClockPosition) =>
  `${bar}.${beat}.${sixteenth}`
