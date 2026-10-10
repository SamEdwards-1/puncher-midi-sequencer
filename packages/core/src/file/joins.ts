import type {
  ModulationJSON,
  PatchJSON,
  PatternStepJSON,
} from "../entities/types"

// Version 6 of a patch file, and 3 of a patterns file, turned a dot's Hold
// and Tie round: they joined the dot to the one before it, and now join it
// to the one after. Each moves back a dot, so a file from before plays as it
// did — the first dot's coming round to the pattern's last. Dots past the
// pattern's length move back too, but one whose place before is already
// taken keeps its own, so no two land on one dot.

/**
 * Where each of a voice's dots' articulations moves to, given the dots that
 * have one to move (set, or driven by a CC).
 */
const movedDots = (
  dots: number,
  patternLength: number,
  has: (dot: number) => boolean,
): number[] => {
  // the last dot is the first's, coming round, whether it has one or not
  const taken = new Set([patternLength - 1])
  const moved: number[] = []
  for (let dot = 0; dot < dots; dot++) {
    const to =
      dot === 0
        ? patternLength - 1
        : dot >= patternLength && taken.has(dot - 1)
          ? dot
          : dot - 1
    moved.push(to)
    if (has(dot)) {
      taken.add(to)
    }
  }
  return moved
}

const isArticulationOf = (modulation: ModulationJSON, voice: number) =>
  modulation.target.kind === "dot" &&
  modulation.target.voice === voice &&
  modulation.target.setting === "articulation"

const withArticulationsMoved = <
  Dot extends Pick<PatternStepJSON, "articulation">,
>(
  pattern: readonly Dot[],
  moved: readonly number[],
): Dot[] => {
  const articulations = pattern.map(
    (): PatternStepJSON["articulation"] => "none",
  )
  pattern.forEach(({ articulation }, dot) => {
    if (articulation !== "none") {
      articulations[moved[dot]] = articulation
    }
  })
  return pattern.map((each, dot) => ({
    ...each,
    articulation: articulations[dot],
  }))
}

/** A voice's dots from before the turn, their holds and ties a dot earlier. */
export const withJoinsAhead = <
  Dot extends Pick<PatternStepJSON, "articulation">,
>(
  pattern: readonly Dot[],
  patternLength: number,
): Dot[] =>
  withArticulationsMoved(
    pattern,
    movedDots(
      pattern.length,
      patternLength,
      (dot) => pattern[dot].articulation !== "none",
    ),
  )

/** A patch from a file before version 6, its holds and ties a dot earlier. */
export const withPatchJoinsAhead = (patch: PatchJSON): PatchJSON => {
  // a dot's articulation and the CC driving it move together
  const moved = patch.voices.map((voice, index) =>
    movedDots(
      voice.pattern.length,
      voice.patternLength,
      (dot) =>
        voice.pattern[dot].articulation !== "none" ||
        patch.modulations.some(
          (modulation) =>
            isArticulationOf(modulation, index) &&
            modulation.target.kind === "dot" &&
            modulation.target.dot === dot,
        ),
    ),
  )
  return {
    ...patch,
    voices: patch.voices.map((voice, index) => ({
      ...voice,
      pattern: withArticulationsMoved(voice.pattern, moved[index]),
    })),
    modulations: patch.modulations.map((modulation) =>
      modulation.target.kind === "dot" &&
      modulation.target.setting === "articulation"
        ? {
            ...modulation,
            target: {
              ...modulation.target,
              dot: moved[modulation.target.voice][modulation.target.dot],
            },
          }
        : modulation,
    ),
  }
}
