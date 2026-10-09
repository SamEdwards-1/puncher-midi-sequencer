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
 * before it, as the voice plays them: the note before a hold sounds on
 * through it, and a tie carries the note before into its own. The first
 * dot's comes round from the pattern's last, so the row draws it in two,
 * out of the one and into the other.
 */
export const patternJoins = (
  pattern: readonly Pick<PatternStepJSON, "articulation">[],
  patternLength: number,
): Join[] =>
  pattern.flatMap(({ articulation }, dot): Join[] => {
    if (articulation === "none") {
      return []
    }
    if (dot > 0) {
      return [{ dot, articulation, from: dot - 1 }]
    }
    return [
      { dot, articulation, from: patternLength - 1, cut: "end" },
      { dot, articulation, from: 0, cut: "start" },
    ]
  })
