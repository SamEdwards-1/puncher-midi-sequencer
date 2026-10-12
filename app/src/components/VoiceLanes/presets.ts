import {
  CustomPresetJSON,
  EuclidReading,
  formatRhythm,
  PaceId,
  RhythmNotation,
  RhythmPreset,
  RhythmPresetGroup,
  RhythmPresetSection,
  readEuclid,
  recognizePattern,
  rhythmPreset,
  VoiceJSON,
  VoiceRule,
} from "@midiseq/core"
import type { LocalizationKey } from "../../localize/messages"

// a language's strings, as useLocalization gives them
type Strings = Record<LocalizationKey, string>

/** A preset's name in the language shown; its English one if it has none. */
export const presetName = (localized: Strings, preset: RhythmPreset) =>
  localized[`sequencer-preset-name-${preset.id}` as LocalizationKey] ??
  preset.name

/** A preset group's name in the language shown. */
export const presetGroupName = (localized: Strings, group: RhythmPresetGroup) =>
  localized[`sequencer-preset-group-${group}`]

/** A preset section's name, Percussion or Melody, in the language shown. */
export const presetSectionName = (
  localized: Strings,
  section: RhythmPresetSection,
) => localized[`sequencer-preset-section-${section}`]

/**
 * A preset as the Presets list, the Preset field and a modulation's values
 * show it: a built-in one, named in the language shown, or one of the
 * patch's custom presets (#257), named as it was saved.
 */
export interface ShownPreset {
  id: string
  name: string
  dots: RhythmNotation
  pace: PaceId
  rule?: VoiceRule
  custom: boolean
}

export const shownBuiltIn = (
  localized: Strings,
  preset: RhythmPreset,
): ShownPreset => ({
  id: preset.id,
  name: presetName(localized, preset),
  dots: preset.dots,
  pace: preset.pace,
  rule: preset.rule,
  custom: false,
})

export const shownCustom = (preset: CustomPresetJSON): ShownPreset => ({
  id: preset.id,
  name: preset.name,
  dots: formatRhythm(preset.dots),
  pace: preset.pace,
  custom: true,
})

/** A preset by id, built-in or one of `custom`; undefined for neither. */
export const shownPreset = (
  localized: Strings,
  id: string,
  custom: readonly CustomPresetJSON[] | undefined,
): ShownPreset | undefined => {
  const builtIn = rhythmPreset(id)
  if (builtIn !== undefined) {
    return shownBuiltIn(localized, builtIn)
  }
  const saved = custom?.find((preset) => preset.id === id)
  return saved && shownCustom(saved)
}

/** What the Presets panel reads off a voice's dots. */
export interface PatternReading extends EuclidReading {
  /** the built-in rhythm the dots are, if they are one and no custom one */
  preset: RhythmPreset | undefined
  /** the patch's custom preset the dots are, which comes first */
  custom: CustomPresetJSON | undefined
}

/** The id of the preset a reading names, custom or built-in. */
export const readingId = (reading: PatternReading) =>
  reading.custom?.id ?? reading.preset?.id

/** The name of the preset a reading names, as shown; undefined for none. */
export const readingName = (localized: Strings, reading: PatternReading) =>
  reading.custom?.name ??
  (reading.preset && presetName(localized, reading.preset))

/**
 * Reads a voice's dots as the Presets panel shows them: the hits and length
 * its Euclidean steppers start from, and the rhythm they are — first a
 * custom preset (`custom`, the patch's) their notation and length match
 * exactly, which was saved from such dots and named, then a built-in one
 * (recognizePattern). Where the dots are E(hits, length) turned, `rotate`
 * is how far: `last`, the turn the panel last drew, if that still gives
 * these dots (a rhythm with a repeat in it, such as E(4, 8), comes out the
 * same turned 0 and 2, and stepping on from 2 should reach 3), and else the
 * smallest that does.
 */
export const readPattern = (
  voice: Pick<VoiceJSON, "pattern" | "patternLength">,
  last?: number,
  custom?: readonly CustomPresetJSON[],
): PatternReading => {
  const notation = formatRhythm(voice.pattern.slice(0, voice.patternLength))
  const saved = custom?.find(
    (preset) =>
      preset.dots.length === voice.patternLength &&
      formatRhythm(preset.dots) === notation,
  )
  const recognized = saved === undefined ? recognizePattern(voice) : null
  return {
    ...readEuclid(voice, last),
    preset:
      recognized?.kind === "preset" ? rhythmPreset(recognized.id) : undefined,
    custom: saved,
  }
}
