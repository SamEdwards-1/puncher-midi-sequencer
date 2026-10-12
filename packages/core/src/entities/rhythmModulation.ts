/**
 * Modulating a voice's rhythm: the preset it plays, and the Euclidean Hits,
 * Length and Rotate of its Presets panel (#257, #310). The values each can
 * take, the value a voice has of its own, and how a step's values play it.
 * modulation.ts reads the step's envelopes (rhythmVoice for the Euclidean
 * values, presetValue for the preset) and calls the helpers here; the Rust
 * engine is handed what they draw (WasmEngine.ts enginePatch), so the rules
 * below live here once and both engines play them alike.
 *
 * A voice's own dots, hand edits and all, are its own value of every rhythm
 * setting: the preset they are (or none, "as drawn"), and the Euclidean
 * hits, length and rotate they read as (readEuclid). Where a step has no
 * envelope for a setting's CC, or one at that own value, the dots play as
 * drawn. Only a value different from the dots' own changes them.
 *
 * Preset — pattern automation (#310) — goes dot by dot:
 * - A dot reads the step's Preset envelope where the dot starts, as a dot's
 *   options are read, and only a value other than its own changes it: that
 *   dot alone becomes the preset's dot at its place in the pattern, the
 *   preset's dots repeated over the voice's (presetDot). The dots that start
 *   while the envelope holds the change are the part of the pattern it
 *   reaches; the rest play as drawn.
 * - It changes dots, nothing else: the voice's pattern length, pace and rule
 *   stay its own, each with a gear of its own (pace never follows a preset).
 * - The envelope counts for one loop of the pattern from the step's start —
 *   the voice's pattern length times its pace, as the step lands
 *   (presetLoopBeats). A dot starting later in the step reads the envelope
 *   at the step's start instead: past one loop the automation is back at
 *   its starting value.
 * The same mask is what a dot selection does when a preset is chosen with it
 * (withPresetOnDots): the preset's dots at their own places, on those dots.
 *
 * Hits, Length and Rotate go step by step: read as the step lands, they turn
 * the dots on and off as E(hits, length, rotate) for the whole step, every
 * dot keeping its other options, as the steppers do (withEuclidValues). They
 * can't be modulated beside Preset (rhythmConflict): a voice's pattern
 * automation is one or the other. Files from before the rule keep Preset's
 * and lose the Euclidean modulations (file.ts, 8 → 9).
 *
 * Custom presets (#257, later) will be values of Preset too: its choices
 * will need the patch's own presets as well as the built-in ones, and an id
 * a modulation names may then be one the patch no longer has. Ids are kept
 * as strings for that; an unknown one plays the dots as drawn.
 */
import { EuclidReading, readEuclid, withEuclidean } from "./euclid"
import { paceBeats } from "./paces"
import {
  presetDots,
  RHYTHM_PRESETS_LISTED,
  recognizePattern,
  rhythmPreset,
} from "./rhythmPresets"
import {
  MAX_PATTERN_LENGTH,
  ModulationTarget,
  ModulationValue,
  PatternStepJSON,
  RhythmSetting,
  VoiceJSON,
} from "./types"

/** The voice settings that redraw its dots, in the order the panel has them. */
export const RHYTHM_SETTINGS: readonly RhythmSetting[] = [
  "preset",
  "euclidHits",
  "euclidLength",
  "euclidRotate",
]

export const isRhythmSetting = (setting: string): setting is RhythmSetting =>
  (RHYTHM_SETTINGS as readonly string[]).includes(setting)

/** Hits, Length and Rotate: the rhythm settings a step reads as it lands. */
export type EuclidSetting = Exclude<RhythmSetting, "preset">

export const EUCLID_SETTINGS: readonly EuclidSetting[] = [
  "euclidHits",
  "euclidLength",
  "euclidRotate",
]

export const isEuclidSetting = (setting: string): setting is EuclidSetting =>
  (EUCLID_SETTINGS as readonly string[]).includes(setting)

/**
 * Preset's values: null first, the voice's own dots as drawn, so an
 * envelope can go back to them; then the presets as the list has them.
 */
export const PRESET_CHOICES: readonly (string | null)[] = [
  null,
  ...RHYTHM_PRESETS_LISTED.map((preset) => preset.id),
]

const run = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, index) => from + index)

// as the panel's steppers reach: Hits 0 to the length, Length 1 to 16,
// Rotate 0 to one short of the length, at their widest
const EUCLID_CHOICES: Record<EuclidSetting, readonly number[]> = {
  euclidHits: run(0, MAX_PATTERN_LENGTH),
  euclidLength: run(1, MAX_PATTERN_LENGTH),
  euclidRotate: run(0, MAX_PATTERN_LENGTH - 1),
}

/** Every value a rhythm setting can take, in the order its field lists them. */
export const rhythmChoices = (
  setting: RhythmSetting,
): readonly ModulationValue[] =>
  setting === "preset" ? PRESET_CHOICES : EUCLID_CHOICES[setting]

// The preset a voice's dots are, if any, for as long as the voice is: the
// engine asks at every dot a Preset envelope reaches.
const ownPresets = new WeakMap<VoiceJSON, string | null>()

const ownPreset = (voice: VoiceJSON) => {
  const known = ownPresets.get(voice)
  if (known !== undefined) {
    return known
  }
  const recognized = recognizePattern(voice)
  const id = recognized?.kind === "preset" ? recognized.id : null
  ownPresets.set(voice, id)
  return id
}

const euclidValue = (reading: EuclidReading, setting: EuclidSetting) =>
  setting === "euclidHits"
    ? reading.hits
    : setting === "euclidLength"
      ? reading.length
      : reading.rotate

/** A rhythm setting's own value: what the voice's dots read as. */
export const ownRhythmValue = (
  voice: VoiceJSON,
  setting: RhythmSetting,
): ModulationValue =>
  setting === "preset"
    ? ownPreset(voice)
    : euclidValue(readEuclid(voice), setting)

/**
 * The rhythm setting whose modulation keeps `target` from having one: a
 * voice's Preset and its Hits, Length and Rotate exclude each other (see
 * the rule at the top of this file). Undefined where nothing does.
 */
export const rhythmConflict = (
  modulated: readonly { target: ModulationTarget }[],
  target: ModulationTarget,
): ModulationTarget | undefined => {
  if (target.kind !== "voice" || !isRhythmSetting(target.setting)) {
    return undefined
  }
  const excludes = (setting: string) =>
    target.setting === "preset"
      ? isEuclidSetting(setting)
      : setting === "preset"
  return modulated.find(
    ({ target: other }) =>
      other.kind === "voice" &&
      other.voice === target.voice &&
      excludes(other.setting),
  )?.target
}

/** A step's values for a voice's Euclidean settings, those it has envelopes for. */
export type EuclidValues = Partial<Record<EuclidSetting, ModulationValue>>

/**
 * A voice as a step's Euclidean values play it, by the rule at the top of
 * this file: the voice itself where none differs from what its dots read as.
 */
export const withEuclidValues = (
  voice: VoiceJSON,
  values: EuclidValues,
): VoiceJSON => {
  const { euclidHits, euclidLength, euclidRotate } = values
  const own = readEuclid(voice)
  const length = typeof euclidLength === "number" ? euclidLength : own.length
  const hits = typeof euclidHits === "number" ? euclidHits : own.hits
  const rotate = typeof euclidRotate === "number" ? euclidRotate : own.rotate
  return length === own.length && hits === own.hits && rotate === own.rotate
    ? voice
    : withEuclidean(voice, Math.min(hits, length), length, rotate)
}

/**
 * How long one loop of a voice's pattern takes, in beats: its pattern
 * length times its pace, as `landed` (the voice as the step lands) has
 * them. A Preset envelope counts for this long from the step's start.
 */
export const presetLoopBeats = (landed: VoiceJSON): number =>
  landed.patternLength * paceBeats(landed.pace)

// A preset's dots, for as long as the app runs: parsed once, not at every
// dot the engine plays.
const parsed = new Map<string, PatternStepJSON[]>()

const dotsOf = (id: string): PatternStepJSON[] | undefined => {
  const known = parsed.get(id)
  if (known !== undefined) {
    return known
  }
  const preset = rhythmPreset(id)
  if (preset === undefined) {
    return undefined
  }
  const dots = presetDots(preset)
  parsed.set(id, dots)
  return dots
}

/**
 * A voice's dot as a Preset value draws it: the preset's dot at the same
 * place, its dots repeated over the voice's, the whole dot as the preset has
 * it. Null where the value doesn't change the dots — As drawn, the preset
 * the dots already are, or an id no preset has.
 */
export const presetDot = (
  voice: VoiceJSON,
  value: ModulationValue,
  dot: number,
): PatternStepJSON | null => {
  if (typeof value !== "string" || value === ownPreset(voice)) {
    return null
  }
  const dots = dotsOf(value)
  return dots === undefined ? null : dots[dot % dots.length]
}

/**
 * A voice with a preset put on some of its dots only — a dot selection —
 * each the preset's dot at its place, as pattern automation draws it; its
 * length, pace and rule, and every other dot, as they were. The voice
 * itself for an unknown id.
 */
export const withPresetOnDots = (
  voice: VoiceJSON,
  id: string,
  dots: readonly number[],
): VoiceJSON => {
  const preset = dotsOf(id)
  if (preset === undefined) {
    return voice
  }
  const chosen = new Set(dots)
  return {
    ...voice,
    pattern: voice.pattern.map((dot, index) =>
      chosen.has(index) ? preset[index % preset.length] : dot,
    ),
  }
}
