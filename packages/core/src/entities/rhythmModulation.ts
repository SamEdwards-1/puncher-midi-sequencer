/**
 * Modulating a voice's rhythm: the preset it plays, and the Euclidean Hits,
 * Length and Rotate of its Presets panel (#257). The values each can take,
 * the value a voice has of its own, and the voice a step's values make of
 * it. modulation.ts (rhythmVoice) reads the step's envelopes and calls
 * withRhythm; the Rust engine is handed the result per step (WasmEngine.ts
 * enginePatch), so the rule below lives here once and both engines play it
 * alike.
 *
 * The rule for dots edited by hand: a voice's own dots are its own value of
 * every rhythm setting — the preset they are (or none, "as drawn"), and the
 * Euclidean hits, length and rotate they read as (readEuclid). A step with
 * no envelope for the setting's CC, or one at that own value, plays the
 * dots exactly as drawn, hand edits and all. Only a value different from the
 * dots' own redraws them, and only on that step: a preset replaces them
 * wholesale (dots, length, pace, rule, as choosing it does), the Euclidean
 * values turn them on and off as E(hits, length, rotate), every dot keeping
 * its other options, as the steppers do. Where a step drives both, the
 * preset goes on first and the Euclidean values are read against its dots.
 * A step's values are read as it lands, as its pace is, so a rhythm never
 * changes under a dot partway through it.
 *
 * Custom presets (#257, later) will be values of Preset too: its choices
 * will need the patch's own presets as well as the built-in ones, and an id
 * a modulation names may then be one the patch no longer has. Ids are kept
 * as strings for that; an unknown one plays the dots as drawn.
 */
import { EuclidReading, readEuclid, withEuclidean } from "./euclid"
import {
  RHYTHM_PRESETS_LISTED,
  recognizePattern,
  withRhythmPreset,
} from "./rhythmPresets"
import {
  MAX_PATTERN_LENGTH,
  ModulationValue,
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
const EUCLID_CHOICES: Record<
  Exclude<RhythmSetting, "preset">,
  readonly number[]
> = {
  euclidHits: run(0, MAX_PATTERN_LENGTH),
  euclidLength: run(1, MAX_PATTERN_LENGTH),
  euclidRotate: run(0, MAX_PATTERN_LENGTH - 1),
}

/** Every value a rhythm setting can take, in the order its field lists them. */
export const rhythmChoices = (
  setting: RhythmSetting,
): readonly ModulationValue[] =>
  setting === "preset" ? PRESET_CHOICES : EUCLID_CHOICES[setting]

// what a voice's dots read as, for every rhythm setting
const ownValues = (voice: VoiceJSON) => {
  const recognized = recognizePattern(voice)
  return {
    preset: recognized?.kind === "preset" ? recognized.id : null,
    euclid: readEuclid(voice),
  }
}

const euclidValue = (reading: EuclidReading, setting: RhythmSetting) =>
  setting === "euclidHits"
    ? reading.hits
    : setting === "euclidLength"
      ? reading.length
      : reading.rotate

/** A rhythm setting's own value: what the voice's dots read as. */
export const ownRhythmValue = (
  voice: VoiceJSON,
  setting: RhythmSetting,
): ModulationValue => {
  const own = ownValues(voice)
  return setting === "preset" ? own.preset : euclidValue(own.euclid, setting)
}

/** A step's values for a voice's rhythm settings, those it has envelopes for. */
export type RhythmValues = Partial<Record<RhythmSetting, ModulationValue>>

/**
 * A voice as a step's rhythm values play it, by the rule at the top of this
 * file: the voice itself where none differs from what its dots read as.
 */
export const withRhythm = (
  voice: VoiceJSON,
  values: RhythmValues,
): VoiceJSON => {
  let played = voice
  const { preset } = values
  if (typeof preset === "string" && preset !== ownValues(voice).preset) {
    played = withRhythmPreset(voice, preset)
  }
  const { euclidHits, euclidLength, euclidRotate } = values
  if (
    euclidHits === undefined &&
    euclidLength === undefined &&
    euclidRotate === undefined
  ) {
    return played
  }
  const own = readEuclid(played)
  const length = typeof euclidLength === "number" ? euclidLength : own.length
  const hits = typeof euclidHits === "number" ? euclidHits : own.hits
  const rotate = typeof euclidRotate === "number" ? euclidRotate : own.rotate
  return length === own.length && hits === own.hits && rotate === own.rotate
    ? played
    : withEuclidean(played, Math.min(hits, length), length, rotate)
}
