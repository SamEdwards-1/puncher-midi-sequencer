import type { PatchJSON, PatternStepJSON } from "../entities/types"

// Version 6 of a patch file, and 3 of a patterns file, turned a dot's Hold
// and Tie round: they joined the dot to the one before it, and now join it
// to the one after. Each moves back a dot, so a file from before plays as it
// did — the first dot's coming round to the pattern's last. Dots past the
// pattern's length move back too, the first of them onto the last dot's
// place only if that is free of one of its own.

// the dot an articulation set on `dot` before moves to
const movedTo = (dot: number, patternLength: number): number =>
  dot === 0 ? patternLength - 1 : dot - 1

/** A voice's dots from before the turn, their holds and ties a dot earlier. */
export const withJoinsAhead = <
  Dot extends Pick<PatternStepJSON, "articulation">,
>(
  pattern: readonly Dot[],
  patternLength: number,
): Dot[] => {
  const articulations = pattern.map(
    (): PatternStepJSON["articulation"] => "none",
  )
  pattern.forEach(({ articulation }, dot) => {
    if (articulation === "none") {
      return
    }
    const to =
      dot === patternLength && articulations[dot - 1] !== "none"
        ? dot
        : dot < patternLength
          ? movedTo(dot, patternLength)
          : dot - 1
    articulations[to] = articulation
  })
  return pattern.map((each, dot) => ({
    ...each,
    articulation: articulations[dot],
  }))
}

/** A patch from a file before version 6, its holds and ties a dot earlier. */
export const withPatchJoinsAhead = (patch: PatchJSON): PatchJSON => ({
  ...patch,
  voices: patch.voices.map((voice) => ({
    ...voice,
    pattern: withJoinsAhead(voice.pattern, voice.patternLength),
  })),
  modulations: patch.modulations.map((modulation) =>
    modulation.target.kind === "dot" &&
    modulation.target.setting === "articulation"
      ? {
          ...modulation,
          target: {
            ...modulation.target,
            dot:
              modulation.target.dot <
              patch.voices[modulation.target.voice].patternLength
                ? movedTo(
                    modulation.target.dot,
                    patch.voices[modulation.target.voice].patternLength,
                  )
                : modulation.target.dot - 1,
          },
        }
      : modulation,
  ),
})
