import type { Articulation, PatternStepJSON } from "@midiseq/core"

/** A hold's bridge or a tie's slur, from one dot to the next, in a row. */
export interface Join {
  /** the dot with the hold or the tie, which the join dims with */
  dot: number
  articulation: Exclude<Articulation, "none">
  /**
   * the dot it leaves from, 0-based, reaching the next; a cut join stays in
   * this one dot's cell
   */
  from: number
  /**
   * Where the row breaks a join the pattern's end carries round: its `end`
   * leaves the pattern's last dot, its `start` comes into the first.
   */
  cut?: "end" | "start"
}

/**
 * The joins a voice's row draws. A hold or a tie joins its dot to the one
 * after it, as the voice plays them: the note on a dot with a hold sounds on
 * through the next, and a tie carries it into the next one's. The pattern's
 * last dot joins round to its first, so the row draws that one in two, out
 * of the one and into the other.
 */
export const patternJoins = (
  pattern: readonly Pick<PatternStepJSON, "articulation">[],
  patternLength: number,
): Join[] =>
  pattern.flatMap(({ articulation }, dot): Join[] => {
    if (articulation === "none") {
      return []
    }
    if (dot !== patternLength - 1) {
      return [{ dot, articulation, from: dot }]
    }
    return [
      { dot, articulation, from: dot, cut: "end" },
      { dot, articulation, from: 0, cut: "start" },
    ]
  })

/**
 * The dots joined up with `dot` by holds and ties, itself among them: the
 * run of dots the voice sounds as one, each holding or tying into the next.
 * A held dot plays nothing of its own, the note before it sounding on, so
 * its notes are the run's. The pattern's last dot joins round to its first,
 * as its joins do.
 */
export const joinedDots = (
  pattern: readonly Pick<PatternStepJSON, "articulation">[],
  patternLength: number,
  dot: number,
): number[] => {
  // a dot past the length plays where a step lengthens the pattern to it
  const length = Math.max(patternLength, dot + 1)
  const joinsAfter = (at: number) =>
    (pattern[at]?.articulation ?? "none") !== "none"
  const joined = [dot]
  for (let at = dot; ; ) {
    at = at > 0 ? at - 1 : length - 1
    if (!joinsAfter(at) || joined.includes(at)) {
      break
    }
    joined.push(at)
  }
  for (let at = dot; joinsAfter(at); ) {
    at = at + 1 < length ? at + 1 : 0
    if (joined.includes(at)) {
      break
    }
    joined.push(at)
  }
  return joined.sort((a, b) => a - b)
}
