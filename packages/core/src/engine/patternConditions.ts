import { PatternCondition, Probability } from "../entities/types"
import { Rng } from "./rng"

export const evalProbability = (probability: Probability, rng: Rng): boolean =>
  probability === 100 || rng.next() * 100 < probability

// pass is how many earlier passes of the pattern have reached this dot, so
// the first loop is pass 0. lastPlayed is whether the voice's dot just before
// this one played a note, null when there was none.
export const evalCondition = (
  condition: PatternCondition,
  pass: number,
  lastPlayed: boolean | null,
): boolean => {
  switch (condition) {
    case "always":
      return true
    case "last":
      return lastPlayed === true
    case "notLast":
      return lastPlayed !== true
  }
  const n = Number.parseInt(condition, 10)
  return condition.endsWith("x")
    ? // n on, once off
      pass % (n + 1) < n
    : // the last loop of every n
      pass % n === n - 1
}
