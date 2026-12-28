import type { Locks, MetricContext } from "../shared/metrics"

/** Linear in stored voices, bounded even when every sequence step is ranked.
 * Octave moves preserve the full pitch-class set, including octave doubles. */
export function octaveCandidates({ notes }: MetricContext, locks: Locks) {
  const bass = Math.min(...notes)
  const result: number[][] = []
  for (let i = 0; i < notes.length; i++) {
    for (const shift of [-24, -12, 12, 24]) {
      const candidate = [...notes]
      candidate[i] += shift
      if (
        candidate[i] < 0 ||
        candidate[i] > 127 ||
        new Set(candidate).size !== candidate.length
      )
        continue
      if (locks.bass && Math.min(...candidate) !== bass) continue
      result.push(candidate.sort((a, b) => a - b))
    }
  }
  return result
}

/** Continuity may also retain a neighboring exact pitch when locks permit. */
export function continuityCandidates(context: MetricContext, locks: Locks) {
  const result = octaveCandidates(context, locks)
  const targets = [...new Set(context.previous)].slice(0, 16)
  for (let i = 0; i < context.notes.length; i++) {
    for (const target of targets) {
      if (locks.pitches && target % 12 !== context.notes[i] % 12) continue
      const candidate = [...context.notes]
      candidate[i] = target
      if (new Set(candidate).size !== candidate.length) continue
      if (locks.bass && Math.min(...candidate) !== Math.min(...context.notes))
        continue
      result.push(candidate)
    }
  }
  return result
}

/** Local harmonic alternatives avoid an exponential voicing search. Shared
 * ranking applies both locks before measuring any candidate. */
export function tensionCandidates({ notes }: MetricContext) {
  const result: number[][] = []
  for (let i = 0; i < notes.length; i++) {
    for (const shift of [-2, -1, 1, 2]) {
      const candidate = [...notes]
      candidate[i] += shift
      if (
        candidate[i] < 0 ||
        candidate[i] > 127 ||
        new Set(candidate).size !== candidate.length
      )
        continue
      result.push(candidate)
    }
  }
  return result
}
