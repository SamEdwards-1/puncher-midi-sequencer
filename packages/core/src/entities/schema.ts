import { bySlot, CUSTOM_PRESET_IDS, presetNameOf } from "./customPresets"
import {
  choiceIndex,
  modulationChoices,
  risingModulation,
  sameTarget,
} from "./modulation"
import { MAX_PACE_BEATS, PACE_BEATS, PaceId } from "./paces"
import { normalizeSteps, SCALE_FITS, ScaleJSON } from "./scale"
import {
  MAX_NUMERATOR,
  MAX_SIGNATURE_BAR,
  MAX_SIGNATURES,
  SIGNATURE_DENOMINATORS,
} from "./signatures"
import {
  CustomPresetJSON,
  EnvelopeJSON,
  EnvelopePointJSON,
  JumpJSON,
  JumpRule,
  MAX_NOTES_PER_STEP,
  MAX_PATTERN_LENGTH,
  MAX_STEPS,
  ModOutJSON,
  ModulationJSON,
  ModulationTarget,
  ModulationValue,
  NOTES_PER_STEP,
  OutputTarget,
  PATTERN_CONDITIONS,
  PatchJSON,
  PatternStepJSON,
  Probability,
  SignatureJSON,
  StepJSON,
  VoiceJSON,
} from "./types"
import {
  after,
  array,
  before,
  boolean,
  Check,
  integer,
  nullable,
  number,
  object,
  oneOf,
  optional,
  string,
  union,
  variant,
  withDefault,
} from "./validate"

const midiValue = integer(0, 127)
const channel = integer(1, 16)
const stepIndex = integer(0, 63)
// how notes outside a scale are fitted; files from before one was kept
// read as up
const fit = withDefault(oneOf(SCALE_FITS), "up")

export const PaceIdSchema: Check<PaceId> = oneOf(
  Object.keys(PACE_BEATS) as PaceId[],
)

export const ProbabilitySchema: Check<Probability> = oneOf([
  10, 25, 33, 50, 67, 75, 90, 100,
])

export const JumpRuleSchema: Check<JumpRule> = variant("kind", {
  always: object({ kind: oneOf(["always"]) }),
  times: object({
    kind: oneOf(["times"]),
    n: oneOf([1, 2, 3, 4, 5, 6, 7]),
  }),
  every: object({ kind: oneOf(["every"]), n: oneOf([2, 3, 4, 5, 6, 7, 8]) }),
})

export const JumpSchema: Check<JumpJSON> = object({
  rule: JumpRuleSchema,
  probability: ProbabilitySchema,
  dest: nullable(stepIndex),
  normal: nullable(stepIndex),
})

export const OutputTargetSchema: Check<OutputTarget> = oneOf([
  "all",
  0,
  1,
  2,
  3,
])

export const EnvelopePointSchema: Check<EnvelopePointJSON> = object({
  // beats from the step's start
  time: number(0, MAX_PACE_BEATS),
  value: midiValue,
})

export const EnvelopeSchema: Check<EnvelopeJSON> = object({
  id: integer(),
  cc: midiValue,
  // a file written when a CC could follow a voice's channel lands on 1
  channel: before((value) => (value === "voice" ? 1 : value), channel),
  shape: optional(oneOf(["steps", "ramps"])),
  // Stable, so two points at one time keep the order that makes their jump.
  points: after(array(EnvelopePointSchema), (points) =>
    points.sort((a, b) => a.time - b.time),
  ),
})

/**
 * Steps once held CC events: a number, a value and a channel, sent on
 * landing. Each becomes an envelope with a single point at the step's start,
 * which sends exactly that.
 */
const envelopesFromCCs = (step: unknown): unknown => {
  if (
    typeof step !== "object" ||
    step === null ||
    !("ccs" in step) ||
    "envelopes" in step
  ) {
    return step
  }
  const { ccs, ...rest } = step as { ccs: unknown }
  return {
    ...rest,
    envelopes: Array.isArray(ccs)
      ? ccs.map((cc) =>
          typeof cc === "object" && cc !== null
            ? {
                id: cc.id,
                cc: cc.cc,
                channel: cc.channel,
                points: [{ time: 0, value: cc.value }],
              }
            : cc,
        )
      : ccs,
  }
}

export const StepSchema: Check<StepJSON> = before(
  envelopesFromCCs,
  object({
    notes: array(midiValue, { max: MAX_NOTES_PER_STEP }),
    envelopes: array(EnvelopeSchema),
    state: oneOf(["normal", "rest", "skip"]),
    jump: JumpSchema,
  }),
)

export const PatternStepSchema: Check<PatternStepJSON> = object({
  on: boolean,
  articulation: oneOf(["none", "hold", "tie"]),
  accent: oneOf(["none", "+", "-"]),
  // dots saved before they had velocities of their own play the voice's
  velocityOffset: withDefault(integer(-126, 126), 0),
  ratchet: oneOf([1, 2, 3, 4]),
  probability: ProbabilitySchema,
  condition: oneOf(PATTERN_CONDITIONS),
})

/** A voice's fields, each with its check. */
export const VOICE_FIELDS = {
  enabled: boolean,
  pace: PaceIdSchema,
  gate: number(0.1, 1),
  rule: oneOf([
    "nth",
    "lowest",
    "highest",
    "random",
    "up",
    "down",
    "updown",
    "downup",
    "updown+",
    "downup+",
    "rise",
    "fall",
    "outsidein",
    "insideout",
    "ends",
    "shuffle",
    "walk",
    "norepeat",
  ]),
  transposeAmt: integer(-24, 24),
  transposeFit: fit,
  patternLength: integer(1, MAX_PATTERN_LENGTH),
  pattern: array(PatternStepSchema, { length: MAX_PATTERN_LENGTH }),
  velocity: integer(1, 127),
  channel,
  // older files predate the built-in sound
  program: withDefault(midiValue, 0),
}

export const ScaleSchema: Check<ScaleJSON> = object({
  tonic: integer(0, 11),
  name: string,
  steps: after(array(integer(0, 11), { min: 1, max: 12 }), normalizeSteps),
  fit,
})

// Scale changes require a full patch sync, so keep them out of the compact
// voice delta fields shared with the binary receiver.
export const VoiceSchema: Check<VoiceJSON> = object({
  ...VOICE_FIELDS,
  scale: optional(ScaleSchema),
})

/**
 * A custom preset (customPresets.ts): in one of the slots, named, its pace,
 * and from one dot to a whole pattern of them. A name is kept as the app
 * would save it.
 */
export const CustomPresetSchema: Check<CustomPresetJSON> = object({
  id: oneOf(CUSTOM_PRESET_IDS),
  name: after(string, presetNameOf),
  pace: PaceIdSchema,
  dots: array(PatternStepSchema, { min: 1, max: MAX_PATTERN_LENGTH }),
})

/** A time signature from a bar on (signatures.ts). */
export const SignatureSchema: Check<SignatureJSON> = object({
  bar: integer(1, MAX_SIGNATURE_BAR),
  numerator: integer(1, MAX_NUMERATOR),
  denominator: oneOf(SIGNATURE_DENOMINATORS),
})

export const ModOutSchema: Check<ModOutJSON> = object({
  source: oneOf([
    "seqX",
    "seqY",
    "phase",
    "actionOr",
    "voice1Random",
    "voice2Random",
    "voice3Random",
    "voice4Random",
  ]),
  enabled: boolean,
  cc: midiValue,
  min: midiValue,
  max: midiValue,
  smoothing: number(0, 1),
})

const voiceIndex = oneOf([0, 1, 2, 3])

// Hold and Sync were Hang and Bump; a patch saved then reads as now.
const RENAMED_ACTIONS: Record<string, string> = { hang: "hold", bump: "sync" }

const renamedAction = (value: unknown) =>
  typeof value === "object" &&
  value !== null &&
  "kind" in value &&
  value.kind === "action" &&
  "setting" in value &&
  typeof value.setting === "string" &&
  value.setting in RENAMED_ACTIONS
    ? { ...value, setting: RENAMED_ACTIONS[value.setting] }
    : value

export const ModulationTargetSchema: Check<ModulationTarget> = before(
  renamedAction,
  variant("kind", {
    voice: object({
      kind: oneOf(["voice"]),
      voice: voiceIndex,
      setting: oneOf([
        "enabled",
        "pace",
        "gate",
        "rule",
        "transposeAmt",
        "transposeFit",
        "patternLength",
        "channel",
        "program",
        // its rhythm, since file version 8
        "preset",
        "euclidHits",
        "euclidLength",
        "euclidRotate",
      ]),
    }),
    sequencer: object({
      kind: oneOf(["sequencer"]),
      setting: oneOf(["pace", "maxNotesPerStep", "syncVoices"]),
    }),
    // a plain union, since an action is one kind whether or not it has a
    // voice
    action: union(
      object({
        kind: oneOf(["action"]),
        setting: oneOf(["sync"]),
        voice: voiceIndex,
      }),
      object({
        kind: oneOf(["action"]),
        setting: oneOf(["hold", "flip", "transpose"]),
      }),
    ),
    dot: object({
      kind: oneOf(["dot"]),
      voice: voiceIndex,
      dot: integer(0, MAX_PATTERN_LENGTH - 1),
      setting: oneOf(["articulation", "ratchet", "probability", "condition"]),
    }),
  }),
)

const ModulationValueSchema: Check<ModulationValue> = union(
  nullable(boolean),
  number(),
  string,
)

/**
 * A range's end is read as the setting's value nearest it, for a number;
 * one the setting has no such value for — a scale the sequencer no longer
 * offers, say — as the setting's first or last value. A Preset range's ends
 * are preset ids, a custom preset's slot among them: every slot is one of
 * Preset's choices whether the patch holds it or not (customPresets.ts), so
 * a range ending on one survives the load. From is always the low end by
 * here: a file saved before version 12 had its falling ranges turned over,
 * envelopes and all, before this check (renames.ts), so a pair still the
 * wrong way round is a file edited by hand, and only its ends are swapped.
 */
export const ModulationSchema: Check<ModulationJSON> = after(
  object({
    target: ModulationTargetSchema,
    cc: midiValue,
    from: ModulationValueSchema,
    to: ModulationValueSchema,
  }),
  (modulation) => {
    const choices = modulationChoices(modulation.target)
    const read = (value: ModulationValue, otherwise: ModulationValue) => {
      const at = choiceIndex(choices, value)
      return at === -1 ? otherwise : choices[at]
    }
    return risingModulation({
      ...modulation,
      from: read(modulation.from, choices[0]),
      to: read(modulation.to, choices[choices.length - 1]),
    })
  },
)

export const PatchSchema: Check<PatchJSON> = object({
  version: oneOf([1]),
  name: string,
  // files from when the grid was 4 × 4 or 8 × 8 named the size instead
  size: before(
    (value) => (value === "small" ? 16 : value === "large" ? MAX_STEPS : value),
    integer(1, MAX_STEPS),
  ),
  loop: object({
    mode: oneOf(["recorded", "all", "custom"]),
    end: stepIndex,
  }),
  // a file from when this was fixed at four, or could ask for sixteen, is
  // read as whatever it meant within today's range
  maxNotesPerStep: before(
    (value) =>
      typeof value === "number"
        ? Math.min(NOTES_PER_STEP, Math.max(1, Math.round(value)))
        : value,
    withDefault(integer(1, NOTES_PER_STEP), NOTES_PER_STEP),
  ),
  syncVoices: boolean,
  pace: PaceIdSchema,
  direction: oneOf(["fwd", "bwd", "fwdbwd", "bwdfwd", "random", "random+"]),
  transposeAmt: integer(-24, 24),
  transposeFit: fit,
  tempo: number(20, 400),
  // files from before scales have none
  scale: withDefault(nullable(ScaleSchema), null),
  steps: array(StepSchema, { length: 64 }),
  voices: array(VoiceSchema, { length: 4 }),
  modOuts: array(ModOutSchema, { length: 8 }),
  // files from before modulation have none; a setting modulated twice keeps
  // the first
  modulations: after(withDefault(array(ModulationSchema), []), (modulations) =>
    modulations.filter(
      (modulation, index) =>
        modulations.findIndex((each) =>
          sameTarget(each.target, modulation.target),
        ) === index,
    ),
  ),
  // files from before custom presets, and patches without, have none; a
  // slot held twice keeps the first, and they're kept in slot order
  customPresets: optional(
    after(
      array(CustomPresetSchema, { max: CUSTOM_PRESET_IDS.length }),
      (presets) =>
        bySlot(
          presets.filter(
            (preset, index) =>
              presets.findIndex((each) => each.id === preset.id) === index,
          ),
        ),
    ),
  ),
  // files from before signatures, and patches all in 4/4, have none; a bar
  // given twice keeps the first, and they're kept in bar order
  signatures: optional(
    after(
      array(SignatureSchema, { min: 1, max: MAX_SIGNATURES }),
      (signatures) =>
        signatures
          .filter(
            (each, index) =>
              signatures.findIndex((other) => other.bar === each.bar) === index,
          )
          .sort((a, b) => a.bar - b.bar),
    ),
  ),
})
