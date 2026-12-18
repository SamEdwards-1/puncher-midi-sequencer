import {
  chordDefinitions,
  chordOfNotes,
  pitchClass,
  progressionVoicings,
} from "@midiseq/core"
import { intervalCounts } from "./intervals"
import { motionInto } from "./motion"

export type Metric = "movement" | "tension"
export type Option = { value: number; notes: readonly number[] }

// A deliberately simple interval-class score, independent of the voicing.
export const tension = (notes: readonly number[]) => {
  if (!notes.length) return null
  const [half, whole, , , , tritone] = intervalCounts(notes)
  return 2 * (half + tritone) + whole
}

export const measure = (
  previous: readonly number[],
  notes: readonly number[],
  metric: Metric,
) =>
  metric === "movement"
    ? (motionInto([previous, notes], 1)?.total ?? null)
    : tension(notes)

const ascending = (a: number, b: number) => a - b

/** One real voicing per reachable radius. Equal scores favor the smallest
 * change to the stored voicing, including the exact original note order. */
export function morphOptions(
  previous: readonly number[],
  notes: readonly number[],
  metric: Metric,
): Option[] {
  const original = measure(previous, notes, metric)
  if (original === null) return []
  const sorted = [...notes].sort(ascending)
  const options = new Map<number, Option>([
    [original, { value: original, notes }],
  ])
  const distance = (to: readonly number[]) =>
    to.reduce((total, n, i) => total + Math.abs(n - sorted[i]), 0)
  const offer = (candidate: number[]) => {
    if (
      candidate.some((n) => n < 0 || n > 127) ||
      new Set(candidate).size !== notes.length
    )
      return
    candidate.sort(ascending)
    const value = measure(previous, candidate, metric)
    if (value === null || value === original) return
    const current = options.get(value)
    if (!current || distance(candidate) < distance(current.notes))
      options.set(value, { value, notes: candidate })
  }
  const chord = chordOfNotes(notes)
  if (chord?.type && chord.root !== null && notes.length <= 4) {
    const key = metric === "movement" ? Math.min(...previous) : sorted[0]
    for (const shape of Object.values(chordDefinitions)) {
      if (metric === "movement" && shape.type !== chord.type) continue
      if (shape.intervals.length > notes.length) continue
      const spec = {
        root: pitchClass(chord.root - key),
        intervals: [...shape.intervals],
      }
      for (const voicing of progressionVoicings(spec, notes.length, key))
        offer(voicing)
    }
  }
  // Octave displacements also cover single notes, open voicings and clusters.
  // For unrecognized harmonies, explore nearby intervals one note at a time.
  if (metric === "movement" || !chord?.type || notes.length > 4) {
    const shifts = metric === "movement" ? [-12, 12] : [-2, -1, 1, 2]
    for (const shift of shifts) {
      for (let i = 0; i < notes.length; i++) {
        const candidate = [...notes]
        candidate[i] += shift
        offer(candidate)
      }
    }
  }
  return [...options.values()].sort((a, b) => a.value - b.value)
}
