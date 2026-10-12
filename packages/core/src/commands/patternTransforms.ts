import { MAX_PATTERN_LENGTH, PatternStepJSON } from "../entities/types"

export type PatternTransform =
  | "reverse"
  | "invert"
  | "mirror"
  | "double"
  | "halve"
  | "random"
  | "clear"
  | "fill"

export const PATTERN_TRANSFORMS: PatternTransform[] = [
  "reverse",
  "invert",
  "mirror",
  "double",
  "halve",
  "random",
  "clear",
  "fill",
]
/**
 * A voice's first `length` dots reshaped, and the length they now take.
 * Whole dots move with their options; invert, clear and fill only switch
 * them on or off. Double plays each dot twice (8 → 16, capped at
 * MAX_PATTERN_LENGTH), halve keeps every other one (16 → 8), mirror makes
 * the second half the first played backwards, and random shuffles the dots
 * so as many stay on. Notes held over several dots stay joined wherever the
 * dots they came from still sit side by side, and a tie never points at a
 * dot that is no longer part of its note.
 */
export const transformDots = (
  dots: PatternStepJSON[],
  length: number,
  kind: PatternTransform,
  random: () => number = Math.random,
): { dots: PatternStepJSON[]; length: number } => {
  const shown = dots.slice(0, length)
  const same = shown.map((_, index) => index)
  switch (kind) {
    case "reverse":
      return rejoin(shown, [...same].reverse())
    case "invert":
      return rejoin(
        shown.map((dot) => ({ ...dot, on: !dot.on })),
        same,
      )
    case "clear":
      return rejoin(
        shown.map((dot) => ({ ...dot, on: false })),
        same,
      )
    case "fill":
      return rejoin(
        shown.map((dot) => ({ ...dot, on: true })),
        same,
      )
    case "mirror": {
      const half = Math.ceil(length / 2)
      return rejoin(
        shown,
        same.map((index) => (index < half ? index : length - 1 - index)),
      )
    }
    case "double":
      return rejoin(
        shown,
        Array.from(
          { length: Math.min(length * 2, MAX_PATTERN_LENGTH) },
          (_, index) => Math.floor(index / 2),
        ),
      )
    case "halve":
      return rejoin(
        shown,
        Array.from({ length: Math.max(1, Math.ceil(length / 2)) }, (_, index) =>
          Math.min(index * 2, length - 1),
        ),
      )
    case "random": {
      const order = [...same]
      for (let index = order.length - 1; index > 0; index--) {
        const other = Math.floor(random() * (index + 1))
        ;[order[index], order[other]] = [order[other], order[index]]
      }
      return rejoin(shown, order)
    }
  }
}

/**
 * The dots `sources` picks out of `dots` (whose on/off may already have
 * changed), with ties redone: two neighbours stay joined when both are on
 * and they came from one note — the same dot twice, or a dot and the one it
 * was tied to or from. A dot that leaves a note ends it with Hold.
 */
const rejoin = (
  dots: PatternStepJSON[],
  sources: number[],
): { dots: PatternStepJSON[]; length: number } => {
  const tied = (from: number, to: number) =>
    dots[from].on && dots[to].on && dots[from].articulation === "tie"
  const joined = (index: number) => {
    if (index + 1 >= sources.length) return false
    const a = sources[index]
    const b = sources[index + 1]
    if (!dots[a].on || !dots[b].on) return false
    if (a === b) return dots[a].articulation !== "none"
    return (b === a + 1 && tied(a, b)) || (a === b + 1 && tied(b, a))
  }
  const result = sources.map((source, index): PatternStepJSON => {
    const dot = dots[source]
    if (joined(index)) return { ...dot, articulation: "tie" }
    const inNote =
      dot.articulation !== "none" || (index > 0 && joined(index - 1))
    return inNote && dot.on ? { ...dot, articulation: "hold" } : dot
  })
  return { dots: result, length: sources.length }
}
