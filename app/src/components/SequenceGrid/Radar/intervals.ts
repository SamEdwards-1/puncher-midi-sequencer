import { pitchClass } from "@midiseq/core"

/** Unordered pairs of unique pitch classes, grouped by interval class 1–6. */
export const intervalPairs = (
  notes: readonly number[],
): [number, number][][] => {
  const pitches = [...new Set(notes.map(pitchClass))].sort((a, b) => a - b)
  const pairs: [number, number][][] = Array.from({ length: 6 }, () => [])
  for (let a = 0; a < pitches.length; a++) {
    for (let b = a + 1; b < pitches.length; b++) {
      const distance = pitches[b] - pitches[a]
      pairs[Math.min(distance, 12 - distance) - 1].push([
        pitches[a],
        pitches[b],
      ])
    }
  }
  return pairs
}

export const intervalCounts = (notes: readonly number[]): number[] =>
  intervalPairs(notes).map((pairs) => pairs.length)

export const sameIntervals = (
  a: readonly number[],
  b: readonly number[],
): boolean => {
  const counts = intervalCounts(a)
  const other = intervalCounts(b)
  return (
    counts.some(Boolean) && counts.every((count, axis) => count === other[axis])
  )
}

/** Shared sequence scale; even an empty sequence has one visible ring. */
export const intervalScale = (steps: readonly (readonly number[])[]): number =>
  steps.reduce((max, notes) => Math.max(max, ...intervalCounts(notes)), 1)
