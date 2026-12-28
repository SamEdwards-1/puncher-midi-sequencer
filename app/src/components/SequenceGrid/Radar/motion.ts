export type MotionPair = { from: number; to: number; delta: number }
export type Motion = { previous: number; pairs: MotionPair[]; total: number }

/** Stored pitches, including octave doubles, paired by rank in grid order. */
export const motionInto = (
  steps: readonly (readonly number[])[],
  selected: number,
): Motion | null => {
  if (steps.length < 2 || selected < 0 || selected >= steps.length) return null
  const previous = (selected + steps.length - 1) % steps.length
  const from = steps[previous]
  const to = steps[selected]
  const valid = (notes: readonly number[]) =>
    notes.length > 0 &&
    notes.every((n) => Number.isInteger(n) && n >= 0 && n <= 127)
  if (!valid(from) || !valid(to) || from.length !== to.length) return null
  const low = [...from].sort((a, b) => a - b)
  const high = [...to].sort((a, b) => a - b)
  const pairs = low.map((note, i) => ({
    from: note,
    to: high[i],
    delta: high[i] - note,
  }))
  return {
    previous,
    pairs,
    total: pairs.reduce((sum, pair) => sum + Math.abs(pair.delta), 0),
  }
}
