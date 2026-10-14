// The pattern editor's demo patch, shared by its Storybook stories and the
// theme studio's live preview, so both draw every dot option the lanes have.
import {
  createDefaultPatternStep,
  defaultModulation,
  type PatchJSON,
  type PatternStepJSON,
  setVoice,
  type VoiceIndex,
} from "@midiseq/core"
import { type FC, useEffect } from "react"
import { usePhoneOpenVoice, useSetSelectedDot } from "../hooks/useSequencerView"

/**
 * The demo voices: all four on, at four paces and lengths, their dots
 * carrying every option the lanes draw, so a step plays through a band, a
 * wrap, holds and ties, chances, ratchets, accents and conditions.
 */
export const patterned = (patch: PatchJSON): PatchJSON => {
  const pattern = (
    length: number,
    changes: Record<number, Partial<PatternStepJSON>>,
  ) => ({
    patternLength: length,
    pattern: Array.from({ length: 16 }, (_, index) => ({
      ...createDefaultPatternStep(),
      ...(index < length ? changes[index] : undefined),
    })),
  })
  let next = setVoice(patch, 0, {
    enabled: true,
    pace: "16th",
    rule: "updown",
    velocity: 80,
    program: 4,
    ...pattern(16, {
      0: { accent: "+" },
      3: { accent: "-" },
      5: { on: false },
      6: { ratchet: 2 },
      8: { accent: "+" },
      10: { probability: 50 },
      12: { condition: "2:2" },
      14: { ratchet: 3 },
    }),
  })
  next = setVoice(next, 1, {
    enabled: true,
    pace: "8th",
    rule: "lowest",
    velocity: 100,
    // an octave and a fifth above the step's lowest note, so its notes sit
    // in the middle of the roll's opening view
    transposeAmt: 19,
    program: 38,
    ...pattern(8, {
      0: { accent: "+", articulation: "hold" },
      2: { on: false, articulation: "tie" },
      5: { on: false },
      6: { ratchet: 2 },
    }),
  })
  next = setVoice(next, 2, {
    enabled: true,
    pace: "8thD",
    rule: "random",
    velocity: 70,
    transposeAmt: 12,
    program: 81,
    ...pattern(5, {
      2: { probability: 50 },
      3: { condition: "notLast" },
      4: { on: false },
    }),
  })
  next = setVoice(next, 3, {
    enabled: true,
    pace: "2nd",
    rule: "highest",
    velocity: 56,
    program: 89,
    ...pattern(4, {
      1: { probability: 75 },
      2: { accent: "-", articulation: "tie" },
      3: { condition: "3:3" },
    }),
  })
  // voice 4's rule driven by a CC, its gear lit in the envelopes' colour
  return {
    ...next,
    modulations: [
      defaultModulation(next, { kind: "voice", voice: 3, setting: "rule" }, 21),
    ],
  }
}

/** Selects a dot, as a right-click on it does, opening its voice. */
export const SelectDot: FC<{ voice: VoiceIndex; dot: number }> = ({
  voice,
  dot,
}) => {
  const select = useSetSelectedDot()
  const [, setPhoneOpen] = usePhoneOpenVoice()
  useEffect(() => {
    select({ voice, dot })
    setPhoneOpen(voice)
  }, [voice, dot, select, setPhoneOpen])
  return null
}
