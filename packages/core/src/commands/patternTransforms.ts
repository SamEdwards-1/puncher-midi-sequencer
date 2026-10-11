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
 * so as many stay on.
 */
export const transformDots = (
  dots: PatternStepJSON[],
  length: number,
  kind: PatternTransform,
  random: () => number = Math.random,
): { dots: PatternStepJSON[]; length: number } => {
  const shown = dots.slice(0, length)
  switch (kind) {
    case "reverse":
      return { dots: shown.reverse(), length }
    case "invert":
      return { dots: shown.map((dot) => ({ ...dot, on: !dot.on })), length }
    case "clear":
      return { dots: shown.map((dot) => ({ ...dot, on: false })), length }
    case "fill":
      return { dots: shown.map((dot) => ({ ...dot, on: true })), length }
    case "mirror": {
      const half = Math.ceil(length / 2)
      return {
        dots: shown.map((dot, index) =>
          index < half ? dot : shown[length - 1 - index],
        ),
        length,
      }
    }
    case "double": {
      const doubled = Math.min(length * 2, MAX_PATTERN_LENGTH)
      return {
        dots: Array.from(
          { length: doubled },
          (_, index) => shown[Math.floor(index / 2)],
        ),
        length: doubled,
      }
    }
    case "halve": {
      const halved = Math.max(1, Math.ceil(length / 2))
      return {
        dots: Array.from({ length: halved }, (_, index) => shown[index * 2]),
        length: halved,
      }
    }
    case "random": {
      for (let index = shown.length - 1; index > 0; index--) {
        const other = Math.floor(random() * (index + 1))
        ;[shown[index], shown[other]] = [shown[other], shown[index]]
      }
      return { dots: shown, length }
    }
  }
}
