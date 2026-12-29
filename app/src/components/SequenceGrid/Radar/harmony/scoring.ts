import { inScale, pitchClass, type ScaleJSON } from "@midiseq/core"
import {
  blocked,
  type Locks,
  type MetricContext,
  type Notes,
} from "../shared/metrics"

export const distinct = (notes: Notes) => [...new Set(notes.map(pitchClass))]
const majorSteps = [0, 2, 4, 5, 7, 9, 11]
export const isMajor = (scale: ScaleJSON | null) =>
  !!scale &&
  scale.steps.length === 7 &&
  majorSteps.every((n) => scale.steps.includes(n))
// Twelve positions must choose a side at the tritone boundary: use -6,
// never +6. In C major G# occupies the -6 position.
export const fifths = [-2, 5, 0, -5, 2, -3, 4, -1, -6, 1, -4, 3]
export function brightnessScore(notes: Notes, scale: ScaleJSON | null) {
  if (!notes.length || !isMajor(scale) || !scale) return null
  const pcs = distinct(notes)
  return (
    pcs.reduce((sum, n) => sum + fifths[pitchClass(n - scale.tonic)], 0) /
    pcs.length
  )
}
export function gravityCues(notes: Notes, scale: ScaleJSON) {
  const pcs = distinct(notes).map((n) => pitchClass(n - scale.tonic))
  return [
    pitchClass(Math.min(...notes) - scale.tonic) === 7,
    pcs.includes(11),
    pcs.includes(5),
  ]
}
export function gravityScore(notes: Notes, scale: ScaleJSON | null) {
  return !notes.length || !isMajor(scale) || !scale
    ? null
    : gravityCues(notes, scale).filter(Boolean).length
}
export function chromaticismScore(notes: Notes, scale: ScaleJSON | null) {
  if (!notes.length || !scale || !scale.steps.length) return null
  const pcs = distinct(notes)
  return Math.round(
    (100 * pcs.filter((n) => !inScale(scale, n)).length) / pcs.length,
  )
}
// At most 24 * stored-note-count proposals. The host eagerly ranks every
// step, so never enumerate Cartesian voicings or every MIDI combination.
export function* harmonyCandidates(context: MetricContext, locks: Locks) {
  const { notes, patch } = context
  for (let i = 0; i < notes.length; i++) {
    for (let delta = -12; delta <= 12; delta++) {
      if (!delta || (locks.pitches && delta % 12)) continue
      const proposal = [...notes]
      proposal[i] += delta
      if (!blocked(notes, proposal, locks, patch.maxNotesPerStep))
        yield proposal
    }
  }
}

export const signed = (n: number) =>
  n < 0 ? `−${+Math.abs(n).toFixed(2)}` : n > 0 ? `+${+n.toFixed(2)}` : "0"
