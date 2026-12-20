import type { PatchJSON } from "@midiseq/core"
import type { ComponentType } from "react"
import type { LocalizationKey } from "../../../../localize/useLocalization"

export type Notes = readonly number[]
export type Steps = readonly Notes[]
export type Locks = { bass: boolean; pitches: boolean }
export type Option = { value: number; notes: Notes }
export type Mark = { source: { to: number; colour: number } | null }
export type MetricContext = {
  steps: Steps
  index: number
  notes: Notes
  previous: Notes
  next: Notes
  successor: number
  jump: number | null
  patch: PatchJSON
}
export type VisibleRange = { start: number; end: number }
export type DetailProps = MetricContext & {
  range: VisibleRange
  comparingJump: boolean
  metric: MetricDefinition
  value: number | null
  ring: number
  locks: Locks
  original: Notes
}
export interface MetricDefinition {
  id: string
  label: LocalizationKey
  unit: LocalizationKey
  hint: LocalizationKey
  explanation: LocalizationKey
  limits?: readonly [number, number]
  formatValue?: (value: number) => string
  unavailable?: LocalizationKey
  score: (context: MetricContext) => number | null
  candidates?: (context: MetricContext, locks: Locks) => Iterable<Notes>
  blocked?: (
    context: MetricContext,
    proposal: Notes,
    locks: Locks,
  ) => LocalizationKey | null
  Detail: ComponentType<DetailProps>
}
export const displayScore = (metric: MetricDefinition, value: number | null) =>
  value === null
    ? "—"
    : (metric.formatValue?.(value) ?? String(+value.toFixed(2)))
export interface WheelTab {
  id: "motion" | "voicing" | "harmony"
  label: LocalizationKey
  metrics: readonly MetricDefinition[]
}
export function contextFor(
  steps: Steps,
  index: number,
  patch: PatchJSON,
  compare = false,
): MetricContext {
  const dest = patch.steps[index].jump.dest
  const jump = dest !== null && dest < steps.length ? dest : null
  const successor = compare && jump !== null ? jump : (index + 1) % steps.length
  return {
    steps,
    index,
    patch,
    notes: steps[index],
    previous: steps[(index + steps.length - 1) % steps.length],
    next: steps[successor],
    successor,
    jump,
  }
}
const classes = (notes: Notes) =>
  notes.reduce((mask, n) => mask | (1 << (n % 12)), 0)
export function blocked(
  original: Notes,
  notes: Notes,
  locks: Locks,
  maxNotesPerStep: number,
): LocalizationKey | null {
  if (notes.some((n) => !Number.isInteger(n) || n < 0 || n > 127))
    return "wheel-bounds"
  if (new Set(notes).size !== notes.length) return "wheel-duplicate"
  // A lower playback limit must not truncate existing imported voicings.
  if (notes.length > Math.max(maxNotesPerStep, original.length))
    return "wheel-limit"
  if (locks.bass && Math.min(...notes) !== Math.min(...original))
    return "wheel-bass-block"
  if (locks.pitches && classes(notes) !== classes(original))
    return "wheel-pitches-block"
  return null
}

const sorted = (notes: Notes) => [...notes].sort((a, b) => a - b)
// Compare pitches by rank, retaining the exact stored order for the starting score.
export function rank(
  notes: Notes,
  value: number | null,
  candidates: Iterable<Notes>,
  score: (proposal: Notes) => number | null,
): Option[] {
  if (value === null) return []
  const original = sorted(notes)
  const distance = (target: Notes) =>
    Math.abs(notes.length - target.length) * 128 +
    sorted(target).reduce((d, n, i) => d + Math.abs(n - (original[i] ?? n)), 0)
  const best = new Map<number, Option>([[value, { value, notes }]])
  for (const candidate of candidates) {
    const result = score(candidate)
    if (result === null || result === value) continue
    const current = best.get(result)
    if (!current || distance(candidate) < distance(current.notes))
      best.set(result, { value: result, notes: candidate })
  }
  return [...best.values()].sort((a, b) => a.value - b.value)
}

export function buildModel(
  metric: MetricDefinition,
  steps: Steps,
  patch: PatchJSON,
  locks: Locks,
  original = steps,
) {
  const contexts = steps.map((_, i) => contextFor(steps, i, patch))
  const values = contexts.map((ctx) => metric.score(ctx))
  let min = 0,
    max = 0
  function include(n: number | null) {
    if (n !== null) {
      min = Math.min(min, n)
      max = Math.max(max, n)
    }
  }
  function forStep(ctx: MetricContext, i: number) {
    if (patch.steps[i].state !== "normal") return []
    return rank(
      ctx.notes,
      values[i],
      metric.candidates?.(ctx, locks) ?? [],
      (notes) => {
        if (
          blocked(original[i], notes, locks, patch.maxNotesPerStep) ||
          metric.blocked?.(ctx, notes, locks)
        )
          return null
        const proposed = steps.slice()
        proposed[i] = notes
        const result = metric.score(contextFor(proposed, i, patch))
        if (metric.limits) return result
        include(result)
        // Fix the radius for changes to either adjacent comparison, including wrap.
        for (const j of [
          (i + 1) % steps.length,
          (i + steps.length - 1) % steps.length,
        ])
          include(metric.score(contextFor(proposed, j, patch)))
        return result
      },
    )
  }
  // Only auto-scaled charts need every possible edit to set the radius.
  // For fixed scales, memoize a row when its editor or drag first needs it.
  // The drag checks array identity to invalidate stale pointer events.
  const options: Option[][] = []
  contexts.forEach((ctx, i) => {
    if (!metric.limits) {
      include(values[i])
      options[i] = forStep(ctx, i)
      return
    }
    let row: Option[] | undefined
    Object.defineProperty(options, i, {
      enumerable: true,
      get: () => (row ??= forStep(ctx, i)),
    })
  })
  const floor = metric.limits?.[0] ?? min
  const ring = metric.limits
    ? (metric.limits[1] - floor) / 4
    : Math.max(1, Math.ceil((max - floor) / 4))
  return { options, values, ring, floor }
}
