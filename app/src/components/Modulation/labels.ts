import {
  Articulation,
  CustomPresetJSON,
  Direction,
  gmProgramName,
  LoopMode,
  ModulationTarget,
  ModulationValue,
  PACE_LABELS,
  PaceId,
  PatternCondition,
  ScaleFit,
  SequencerSetting,
  VoiceRule,
} from "@midiseq/core"
import { instrumentName } from "../../localize/instrument"
import { Format, LocalizationKey } from "../../localize/useLocalization"
import { scaleNameLabel, TONICS } from "../../theory/scales"
import { paceLabel } from "../ui/PaceIcon"
import { shownPreset } from "../VoiceLanes/presets"

type Localized = Record<LocalizationKey, string>

/**
 * A condition as the app names it: words for those that are words, and
 * notation, the same in every language, for the cycles.
 */
export const conditionLabel = (
  condition: PatternCondition,
  localized: Record<
    "sequencer-dot-always" | "sequencer-dot-last" | "sequencer-dot-not-last",
    string
  >,
) =>
  condition === "always"
    ? localized["sequencer-dot-always"]
    : condition === "last"
      ? localized["sequencer-dot-last"]
      : condition === "notLast"
        ? localized["sequencer-dot-not-last"]
        : condition

/**
 * One of a setting's values as its field shows it: "8th D", "35%", "+7". A
 * Preset's custom slot is named by the preset in it, from `custom` (the
 * patch's); an empty one plays the dots, so it reads As drawn. `say` puts
 * paces and scale names in the page's language; without it, as the webmcp
 * tools call it, they stay the core's English.
 */
export const modulationValueLabel = (
  target: ModulationTarget,
  value: ModulationValue,
  localized: Localized,
  custom?: readonly CustomPresetJSON[],
  say?: Format,
): string => {
  switch (target.setting) {
    case "pace":
      return say === undefined
        ? PACE_LABELS[value as PaceId]
        : paceLabel(say, value as PaceId)
    case "gate":
      return `${Math.round((value as number) * 100)}%`
    case "rule":
      return localized[`sequencer-rule-${value as VoiceRule}`]
    case "transposeAmt":
      return (value as number) > 0 ? `+${value}` : String(value)
    case "direction":
      return localized[`sequencer-direction-${value as Direction}`]
    case "loop":
      return localized[`sequencer-loop-${value as LoopMode}`]
    case "transposeFit":
      return localized[`sequencer-scale-fit-${value as ScaleFit}`]
    case "preset":
      // null is the voice's own dots, as drawn
      return (
        (typeof value === "string"
          ? shownPreset(localized, value, custom)?.name
          : undefined) ?? localized["sequencer-preset-as-drawn"]
      )
    case "euclidHits":
    case "euclidLength":
    case "euclidRotate":
    case "patternLength":
    case "size":
    case "maxNotesPerStep":
    case "channel":
      return String(value)
    case "tonic":
      return TONICS[value as number]
    case "scale":
      return value === null
        ? localized["sequencer-scale-none"]
        : scaleNameLabel(value as string, say)
    case "program":
      // without `say`, as the webmcp tools call it, the core's English
      return say === undefined
        ? gmProgramName(value as number)
        : instrumentName(localized, value as number)
    case "articulation":
      return localized[`sequencer-dot-articulation-${value as Articulation}`]
    case "ratchet":
      return value === 1 ? localized["sequencer-dot-none"] : `${value}x`
    case "probability":
      return `${value}%`
    case "condition":
      return conditionLabel(value as PatternCondition, localized)
    case "enabled":
    case "syncVoices":
    case "hold":
    case "sync":
    case "flip":
    case "transpose":
      return value
        ? localized["sequencer-action-on"]
        : localized["sequencer-action-off"]
  }
}

// each setting's field, as it is labelled — but for a voice's fit, "Scale
// fit" beside the Transpose it goes with, named for it here; the
// sequencer's is its Recording fit
const FIELDS: Record<ModulationTarget["setting"], LocalizationKey> = {
  size: "sequencer-size",
  direction: "sequencer-direction",
  loop: "sequencer-loop",
  transposeAmt: "sequencer-transpose-amt",
  maxNotesPerStep: "sequencer-max-notes",
  enabled: "sequencer-voice-enable",
  syncVoices: "sequencer-sync-voices",
  pace: "sequencer-pace",
  gate: "sequencer-voice-gate",
  rule: "sequencer-voice-rule",
  patternLength: "sequencer-voice-pattern-length",
  preset: "sequencer-preset",
  // "Euclidean length", so it isn't read as the Pattern's length
  euclidHits: "sequencer-modulation-euclid-hits",
  euclidLength: "sequencer-modulation-euclid-length",
  euclidRotate: "sequencer-modulation-euclid-rotate",
  channel: "sequencer-voice-channel",
  program: "sequencer-voice-instrument",
  tonic: "sequencer-scale-tonic",
  scale: "sequencer-scale",
  transposeFit: "sequencer-modulation-tab-transpose-fit",
  hold: "sequencer-action-hold",
  sync: "sequencer-action-sync",
  flip: "sequencer-action-flip",
  transpose: "sequencer-action-transpose",
  articulation: "sequencer-dot-articulation",
  ratchet: "sequencer-dot-ratchet",
  probability: "sequencer-dot-probability",
  condition: "sequencer-dot-condition",
}

// whose a setting is: "Voice 2", "Voice 2 · Dot 5", the Actions' or the
// Sequencer's
const ownerLabel = (target: ModulationTarget, localized: Localized) =>
  target.kind === "dot"
    ? `${localized["sequencer-voice"]} ${target.voice + 1} · ${localized["sequencer-voice-dot"]} ${target.dot + 1}`
    : "voice" in target
      ? `${localized["sequencer-voice"]} ${target.voice + 1}`
      : target.kind === "action"
        ? localized["sequencer-actions"]
        : localized["sequencer-panel"]

/**
 * Where a setting is and what it's called: "Voice 2 · Pace". A voice's
 * Sync is its voice's, the other actions the Actions'; a dot's options are
 * its voice's and its own.
 */
export const modulationTargetLabel = (
  target: ModulationTarget,
  localized: Localized,
): string =>
  `${ownerLabel(target, localized)} · ${
    localized[
      target.kind === "sequencer" && target.setting === "transposeFit"
        ? "sequencer-record-fit"
        : FIELDS[target.setting]
    ]
  }`

// shorter, for a lane's tab
const TABS: Record<ModulationTarget["setting"], LocalizationKey> = {
  ...FIELDS,
  tonic: "sequencer-modulation-tab-tonic",
}

// the sequencer's tabs for the settings a voice has too
const SEQUENCER_TABS: Partial<Record<SequencerSetting, LocalizationKey>> = {
  pace: "sequencer-modulation-tab-sequencer-pace",
  transposeAmt: "sequencer-modulation-tab-sequencer-transpose",
  transposeFit: "sequencer-modulation-tab-sequencer-transpose-fit",
}

/**
 * A modulation's lane, named for the setting it drives: a voice's with the
 * voice's number, as its Velocity tab is — "Pace 2", "Sync 2" — a dot's
 * with its voice's and its own — "Ratchet 2·5" — and the sequencer's pace
 * and transpose told apart from the voices'.
 */
export const modulationTabLabel = (
  target: ModulationTarget,
  localized: Localized,
): string =>
  target.kind === "dot"
    ? `${localized[TABS[target.setting]]} ${target.voice + 1}·${target.dot + 1}`
    : "voice" in target
      ? `${localized[TABS[target.setting]]} ${target.voice + 1}`
      : localized[
          (target.kind === "sequencer" && SEQUENCER_TABS[target.setting]) ||
            TABS[target.setting]
        ]
