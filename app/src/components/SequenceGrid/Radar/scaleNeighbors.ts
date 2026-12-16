import { pitchClass, ScaleJSON } from "@midiseq/core"
import { SCALE_CHOICES, TONICS } from "../../../theory/scales"

const chromatic = TONICS.map((_, i) => i)

export const pitchSet = (notes: readonly number[]) =>
  [...new Set(notes.map(pitchClass))].sort((a, b) => a - b)

export const scalePitches = (scale: ScaleJSON | null) =>
  scale ? pitchSet(scale.steps.map((n) => n + scale.tonic)) : chromatic

// Build once, retaining alternate names until we know the user's tonic.
const library = SCALE_CHOICES.flatMap((choice) =>
  chromatic.map((tonic) => {
    const scale = {
      tonic,
      name: choice.name,
      steps: choice.steps,
      fit: "up" as const,
    }
    const pitches = scalePitches(scale)
    return { scale, pitches, key: pitches.join(",") }
  }),
)

/** Replacing one pitch, adding one and removing one each count as one
 * edit. On a tie prefer the same size. Equivalent sets share a suggestion. */
export function scaleNeighbors(
  source: number[],
  reference: ScaleJSON | null,
  matchingNotes: boolean,
) {
  if (!source.length) return []
  const ranked = library
    .map((item) => {
      const shared = item.pitches.filter((n) => source.includes(n)).length
      const missing = source.length - shared
      return {
        ...item,
        shared,
        missing,
        cost: Math.max(missing, item.pitches.length - shared),
        sizeChange: Math.abs(item.pitches.length - source.length),
      }
    })
    .filter((item) => matchingNotes || item.cost > 0)
  const priority = (scale: ScaleJSON) =>
    Number(scale.name === reference?.name) * 2 +
    Number(scale.tonic === reference?.tonic)
  ranked.sort(
    (a, b) =>
      (matchingNotes ? a.missing - b.missing : 0) ||
      a.cost - b.cost ||
      a.sizeChange - b.sizeChange ||
      b.shared - a.shared ||
      priority(b.scale) - priority(a.scale),
  )
  const seen = new Set<string>()
  return ranked
    .filter((item) => {
      if (seen.has(item.key)) return false
      seen.add(item.key)
      return true
    })
    .slice(0, 6)
}
