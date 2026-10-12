import { createDefaultPatternStep } from "./defaults"
import { euclidean } from "./euclid"
import { PaceId } from "./paces"
import {
  MAX_PATTERN_LENGTH,
  PatternCondition,
  PatternStepJSON,
  Probability,
  VoiceJSON,
  VoiceRule,
} from "./types"

/**
 * A rhythm's dots, one character each: `x` on, `X` on with an accent +, `o`
 * a ghost note (on, at low probability), `.` off, and `~` on and joined to
 * the dot before, so a note sounds through it: the dot before is tied into
 * it, and the last dot of a run is held to its end.
 */
export type RhythmNotation = string

// how likely a ghost note is to play
export const GHOST_PROBABILITY: Probability = 50

export type RhythmPresetGroup =
  | "pulses"
  | "drums"
  | "clave"
  | "phrases"
  | "polymeters"
  | "variations"

export const RHYTHM_PRESET_GROUPS: RhythmPresetGroup[] = [
  "pulses",
  "drums",
  "clave",
  "phrases",
  "polymeters",
  "variations",
]

export type RhythmPresetSection = "percussion" | "melody"

/**
 * The presets' groups under the two kinds of voice they are for: the drum
 * patterns, claves, polymeters and fills for a percussion voice; the plain
 * pulses and the held and tied phrases for a melodic one. Each group is in
 * exactly one section, in the order the presets are listed.
 */
export const RHYTHM_PRESET_SECTIONS: readonly {
  id: RhythmPresetSection
  groups: readonly RhythmPresetGroup[]
}[] = [
  { id: "percussion", groups: ["drums", "clave", "polymeters", "variations"] },
  { id: "melody", groups: ["pulses", "phrases"] },
]

export interface RhythmPreset {
  // stable and language-neutral; the app localizes the name by it
  id: string
  // the English name
  name: string
  group: RhythmPresetGroup
  // a dot has no length of its own, so every preset says how far apart its
  // dots are
  pace: PaceId
  rule?: VoiceRule
  dots: RhythmNotation
  // dots from `from` on play only on this condition
  condition?: { from: number; value: PatternCondition }
}

export const RHYTHM_PRESETS: RhythmPreset[] = [
  // Pulses
  {
    id: "every-dot",
    name: "Every dot",
    group: "pulses",
    pace: "16th",
    dots: "xxxxxxxx",
  },
  {
    id: "quarters",
    name: "Quarters",
    group: "pulses",
    pace: "4th",
    dots: "xxxx",
  },
  {
    id: "offbeats",
    name: "Offbeats",
    group: "pulses",
    pace: "8th",
    dots: ".x.x.x.x",
  },
  {
    id: "every-third",
    name: "Every third",
    group: "pulses",
    pace: "16th",
    dots: "x..",
  },
  // Drums
  {
    id: "four-on-the-floor",
    name: "Four on the floor",
    group: "drums",
    pace: "16th",
    dots: "X...X...X...X...",
  },
  {
    id: "backbeat",
    name: "Backbeat",
    group: "drums",
    pace: "16th",
    dots: "....X.......X...",
  },
  {
    id: "eighth-hats",
    name: "Eighth hats",
    group: "drums",
    pace: "16th",
    dots: "X.x.X.x.X.x.X.x.",
  },
  {
    id: "boom-bap",
    name: "Boom bap",
    group: "drums",
    pace: "16th",
    dots: "X......x..X.....",
  },
  {
    id: "shaker",
    name: "Shaker",
    group: "drums",
    pace: "16th",
    dots: "Xxo.Xxo.",
  },
  // Clave & Latin
  {
    id: "son-clave-3-2",
    name: "Son clave 3–2",
    group: "clave",
    pace: "16th",
    dots: "X..x..x...x.x...",
  },
  {
    id: "rumba-clave",
    name: "Rumba clave",
    group: "clave",
    pace: "16th",
    dots: "X..x...x..x.x...",
  },
  {
    id: "tresillo",
    name: "Tresillo",
    group: "clave",
    pace: "16th",
    dots: "X..x..x.",
  },
  {
    id: "cinquillo",
    name: "Cinquillo",
    group: "clave",
    pace: "16th",
    dots: "X.xx.xx.",
  },
  {
    id: "bossa-nova",
    name: "Bossa nova",
    group: "clave",
    pace: "16th",
    dots: "X..x..x...x..x..",
  },
  {
    id: "cascara",
    name: "Cáscara",
    group: "clave",
    pace: "16th",
    dots: "X.x.xx.x.x.xx.x.",
  },
  // Phrases
  {
    id: "sustained",
    name: "Sustained",
    group: "phrases",
    pace: "4th",
    dots: "x~~~",
  },
  {
    id: "quarters-legato",
    name: "Quarters legato",
    group: "phrases",
    pace: "8th",
    dots: "x~x~x~x~",
  },
  {
    id: "dotted-eighths",
    name: "Dotted eighths",
    group: "phrases",
    pace: "16th",
    dots: "x~~x~~x~~x~~x~~.",
  },
  {
    id: "charleston",
    name: "Charleston",
    group: "phrases",
    pace: "8th",
    dots: "x~~x~...",
  },
  {
    id: "habanera",
    name: "Habanera",
    group: "phrases",
    pace: "16th",
    dots: "x~~xx~x~",
  },
  {
    id: "pedal-and-answer",
    name: "Pedal and answer",
    group: "phrases",
    pace: "8th",
    rule: "ends",
    dots: "x~~~.xxx",
  },
  {
    id: "arpeggio-run",
    name: "Arpeggio run",
    group: "phrases",
    pace: "16th",
    rule: "up",
    dots: "xxxxxxx~",
  },
  {
    id: "call-and-rest",
    name: "Call and rest",
    group: "phrases",
    pace: "8th",
    dots: "xx.x~...",
  },
  // Polymeters
  {
    id: "five-against-four",
    name: "Five against four",
    group: "polymeters",
    pace: "16th",
    dots: "X.x.x",
  },
  {
    id: "seven",
    name: "Seven",
    group: "polymeters",
    pace: "16th",
    dots: "X.x.xx.",
  },
  {
    id: "gallop",
    name: "Gallop (8th triplet)",
    group: "polymeters",
    pace: "8thT",
    dots: "x~xx~xx~xx~x",
  },
  // Variations
  {
    id: "ghost-notes",
    name: "Ghost notes",
    group: "variations",
    pace: "16th",
    dots: "X.o.x.oox.o.X.oo",
  },
  {
    id: "fill-every-fourth",
    name: "Fill every fourth",
    group: "variations",
    pace: "16th",
    dots: "X...x...X...xxxx",
    condition: { from: 13, value: "4:4" },
  },
]

export const rhythmPreset = (id: string): RhythmPreset | undefined =>
  RHYTHM_PRESETS.find((preset) => preset.id === id)

/**
 * The dots a notation stands for, as many as it has characters, at most
 * MAX_PATTERN_LENGTH. Throws on any other character, a `~` with no dot
 * before it to join, or an empty or overlong string.
 */
export const parseRhythm = (notation: RhythmNotation): PatternStepJSON[] => {
  if (notation.length === 0 || notation.length > MAX_PATTERN_LENGTH) {
    throw new Error(`A rhythm has 1 to ${MAX_PATTERN_LENGTH} dots`)
  }
  const dots: PatternStepJSON[] = []
  for (const char of notation) {
    const dot = createDefaultPatternStep()
    if (char === ".") {
      dot.on = false
    } else if (char === "X") {
      dot.accent = "+"
    } else if (char === "o") {
      dot.probability = GHOST_PROBABILITY
    } else if (char === "~") {
      const before = dots[dots.length - 1]
      if (!before?.on) throw new Error("A ~ joins the dot before it")
      before.articulation = "tie"
      dot.articulation = "hold"
    } else if (char !== "x") {
      throw new Error(`Unknown rhythm character ${char}`)
    }
    dots.push(dot)
  }
  return dots
}

/**
 * Writes dots back as notation, reading only what it can express: on,
 * accent +, a ghost's probability and the joins `~` stands for.
 */
export const formatRhythm = (dots: PatternStepJSON[]): RhythmNotation =>
  dots
    .map((dot, index) => {
      if (!dot.on) return "."
      if (
        index > 0 &&
        dots[index - 1].on &&
        dots[index - 1].articulation === "tie"
      ) {
        return "~"
      }
      if (dot.accent === "+") return "X"
      if (dot.probability < 100) return "o"
      return "x"
    })
    .join("")

/** A preset's dots, with its condition on those it applies to. */
export const presetDots = (preset: RhythmPreset): PatternStepJSON[] =>
  parseRhythm(preset.dots).map((dot, index) =>
    preset.condition && index >= preset.condition.from
      ? { ...dot, condition: preset.condition.value }
      : dot,
  )

export type RecognizedPattern =
  | { kind: "preset"; id: string }
  | { kind: "euclidean"; hits: number; length: number; rotate: number }

const onOff = (dots: { on: boolean }[]) =>
  dots.map((dot) => (dot.on ? "x" : ".")).join("")

/**
 * What a voice's dots are: the first preset whose on and off dots and
 * length they match, else the Euclidean rhythm they are at the smallest
 * rotation, else null. Accents and every other option are ignored, except
 * that a preset whose notation they match exactly wins over one that only
 * shares its on and off dots.
 */
export const recognizePattern = (
  voice: Pick<VoiceJSON, "pattern" | "patternLength">,
): RecognizedPattern | null => {
  const dots = voice.pattern.slice(0, voice.patternLength)
  const shape = onOff(dots)
  // Holds turn off dots on, so Sustained and Quarters share a shape; one
  // whose notation the dots match exactly comes first.
  const notation = formatRhythm(dots)
  const preset =
    RHYTHM_PRESETS.find((candidate) => candidate.dots === notation) ??
    RHYTHM_PRESETS.find(
      (candidate) => onOff(parseRhythm(candidate.dots)) === shape,
    )
  if (preset) return { kind: "preset", id: preset.id }

  const length = dots.length
  const hits = dots.filter((dot) => dot.on).length
  for (let rotate = 0; rotate < length; rotate++) {
    const candidate = euclidean(hits, length, rotate)
    if (candidate.every((on, index) => on === dots[index].on)) {
      return { kind: "euclidean", hits, length, rotate }
    }
  }
  return null
}

/**
 * The presets in the order the Presets panel lists them: section by
 * section, group by group. A modulated Preset runs through them in this
 * order, as a modulated select runs through its options.
 */
export const RHYTHM_PRESETS_LISTED: readonly RhythmPreset[] =
  RHYTHM_PRESET_SECTIONS.flatMap((section) =>
    section.groups.flatMap((group) =>
      RHYTHM_PRESETS.filter((preset) => preset.group === group),
    ),
  )

/**
 * What putting a preset on a voice takes from it: its dots, all their
 * options, its pace and, where it has one, its rule. A built-in preset's
 * (presetDots), or a custom one's from the patch (customPresets.ts).
 */
export interface PresetRhythm {
  dots: readonly PatternStepJSON[]
  pace: PaceId
  rule?: VoiceRule
}

/**
 * A voice as a preset's rhythm leaves it (see applyRhythmPreset): its dots,
 * their number as the pattern length, its pace and, where it has one, its
 * rule. The preset's dots keep nothing of the ones they replace, and those
 * past its length go back to defaults.
 */
export const withRhythm = (
  voice: VoiceJSON,
  { dots, pace, rule }: PresetRhythm,
): VoiceJSON => ({
  ...voice,
  pattern: Array.from(
    { length: voice.pattern.length },
    (_, index) => dots[index] ?? createDefaultPatternStep(),
  ),
  patternLength: dots.length,
  pace,
  ...(rule ? { rule } : {}),
})

/** A voice as a built-in preset leaves it (withRhythm); itself for an unknown id. */
export const withRhythmPreset = (voice: VoiceJSON, id: string): VoiceJSON => {
  const preset = rhythmPreset(id)
  return preset
    ? withRhythm(voice, {
        dots: presetDots(preset),
        pace: preset.pace,
        rule: preset.rule,
      })
    : voice
}
