import { UNDEFINED_CCS } from "../midi/ccNames"
import { envelopeShape, valueAt } from "./envelope"
import {
  dotKey,
  envelopeLookup,
  modulationLookup,
  modulationTargetKey,
} from "./lookup"
import { PACES, PaceId } from "./paces"
import {
  EuclidValues,
  heldPresetChoices,
  isEuclidSetting,
  isRhythmSetting,
  ownRhythmValue,
  presetDot,
  presetLoopBeats,
  rhythmChoices,
  withEuclidValues,
} from "./rhythmModulation"
import { SCALE_FITS, ScaleFit, ScaleJSON } from "./scale"
import {
  ActionTarget,
  Articulation,
  Direction,
  DotSetting,
  LoopMode,
  MAX_PATTERN_LENGTH,
  MAX_STEPS,
  ModulationJSON,
  ModulationTarget,
  ModulationValue,
  NOTES_PER_STEP,
  PATTERN_CONDITIONS,
  PatchJSON,
  PatternStepJSON,
  Probability,
  Ratchet,
  ScaleChoiceJSON,
  StepIndex,
  StepJSON,
  VoiceIndex,
  VoiceJSON,
  VoiceRule,
} from "./types"

/** The rules in the order the Rule field lists them. */
export const VOICE_RULES: VoiceRule[] = [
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
]

/**
 * The scales the sequencer's Scale field offers, and their steps. A
 * modulation reaches each of them at every tonic, and none: all of that has
 * to fit in a CC's 128 values, so there are ten.
 */
export const SEQUENCER_SCALES: { name: string; steps: number[] }[] = [
  { name: "major", steps: [0, 2, 4, 5, 7, 9, 11] },
  { name: "minor", steps: [0, 2, 3, 5, 7, 8, 10] },
  { name: "dorian", steps: [0, 2, 3, 5, 7, 9, 10] },
  { name: "phrygian", steps: [0, 1, 3, 5, 7, 8, 10] },
  { name: "lydian", steps: [0, 2, 4, 6, 7, 9, 11] },
  { name: "mixolydian", steps: [0, 2, 4, 5, 7, 9, 10] },
  { name: "harmonicMinor", steps: [0, 2, 3, 5, 7, 8, 11] },
  { name: "majorPentatonic", steps: [0, 2, 4, 7, 9] },
  { name: "minorPentatonic", steps: [0, 3, 5, 7, 10] },
  { name: "minorBlues", steps: [0, 3, 5, 6, 7, 10] },
]

/** A scale of SEQUENCER_SCALES at a tonic; null for a name it hasn't. */
export const sequencerScale = (
  { tonic, name }: ScaleChoiceJSON,
  fit: ScaleFit,
): ScaleJSON | null => {
  const scale = SEQUENCER_SCALES.find((each) => each.name === name)
  return scale === undefined
    ? null
    : { tonic, name, steps: [...scale.steps], fit }
}

// what each field can be set to, in the order it lists them
const GATES = Array.from({ length: 19 }, (_, index) => (10 + index * 5) / 100)
const TRANSPOSE_AMOUNTS = Array.from({ length: 49 }, (_, index) => index - 24)
const SIZES = Array.from({ length: MAX_STEPS }, (_, index) => index + 1)
const NOTE_COUNTS = Array.from(
  { length: NOTES_PER_STEP },
  (_, index) => index + 1,
)
const DIRECTIONS: Direction[] = [
  "fwd",
  "bwd",
  "fwdbwd",
  "bwdfwd",
  "random",
  "random+",
]
const LOOP_MODES: LoopMode[] = ["recorded", "all", "custom"]
const PATTERN_LENGTHS = Array.from(
  { length: MAX_PATTERN_LENGTH },
  (_, index) => index + 1,
)
// an action, a voice's Enable or Sync voices is off or on
const SWITCH_STATES = [false, true]
// C to B
const TONICS = Array.from({ length: 12 }, (_, tonic) => tonic)
// none, then each scale the Scale field offers
const SCALES: (string | null)[] = [
  null,
  ...SEQUENCER_SCALES.map(({ name }) => name),
]
const CHANNELS = Array.from({ length: 16 }, (_, index) => index + 1)
const PROGRAMS = Array.from({ length: 128 }, (_, program) => program)
const ARTICULATIONS: Articulation[] = ["none", "hold", "tie"]
const RATCHETS: Ratchet[] = [1, 2, 3, 4]
const PROBABILITIES: Probability[] = [100, 90, 75, 67, 50, 33, 25, 10]

// a dot's options, as its options list each of them
const DOT_CHOICES: Record<DotSetting, readonly ModulationValue[]> = {
  articulation: ARTICULATIONS,
  ratchet: RATCHETS,
  probability: PROBABILITIES,
  condition: PATTERN_CONDITIONS,
}

/**
 * Every value a setting can take, in the order its field lists them — a
 * modulation's range is a run of these. No setting has more than a CC has
 * values, so each can be reached.
 */
export const modulationChoices = (
  target: ModulationTarget,
): readonly ModulationValue[] => {
  if (target.kind === "dot") {
    return DOT_CHOICES[target.setting]
  }
  switch (target.setting) {
    case "pace":
      return PACES
    case "gate":
      return GATES
    case "rule":
      return VOICE_RULES
    case "transposeAmt":
      return TRANSPOSE_AMOUNTS
    case "size":
      return SIZES
    case "maxNotesPerStep":
      return NOTE_COUNTS
    case "direction":
      return DIRECTIONS
    case "loop":
      return LOOP_MODES
    case "transposeFit":
      return SCALE_FITS
    case "patternLength":
      return PATTERN_LENGTHS
    case "tonic":
      return TONICS
    case "scale":
      return SCALES
    case "channel":
      return CHANNELS
    case "program":
      return PROGRAMS
    case "preset":
    case "euclidHits":
    case "euclidLength":
    case "euclidRotate":
      return rhythmChoices(target.setting)
    case "enabled":
    case "syncVoices":
    case "hold":
    case "sync":
    case "flip":
    case "transpose":
      return SWITCH_STATES
  }
}

const keyOf = (value: ModulationValue): string =>
  value === null ? "none" : String(value)

/** Whether two of a setting's values are the same one. */
export const sameModulationValue = (
  a: ModulationValue,
  b: ModulationValue,
): boolean => keyOf(a) === keyOf(b)

/**
 * Where `value` is among `choices`: exactly, or for a number, whichever is
 * nearest it. -1 for a value that isn't there.
 */
export const choiceIndex = (
  choices: readonly ModulationValue[],
  value: ModulationValue,
): number => {
  const key = keyOf(value)
  const exact = choices.findIndex((choice) => keyOf(choice) === key)
  if (exact !== -1 || typeof value !== "number") {
    return exact
  }
  return choices.reduce<number>(
    (nearest, choice, index) =>
      typeof choice === "number" &&
      (nearest === -1 ||
        Math.abs(choice - value) <
          Math.abs((choices[nearest] as number) - value))
        ? index
        : nearest,
    -1,
  )
}

// A modulation's ends as indexes into its setting's choices, kept for as
// long as the modulation is: the engine reads them at every note. An end
// the setting hasn't stands for its first or last value.
const ends = new WeakMap<ModulationJSON, [number, number]>()

const rangeEnds = (modulation: ModulationJSON): [number, number] => {
  const known = ends.get(modulation)
  if (known !== undefined) {
    return known
  }
  const choices = modulationChoices(modulation.target)
  const from = choiceIndex(choices, modulation.from)
  const to = choiceIndex(choices, modulation.to)
  const found: [number, number] = [
    from === -1 ? 0 : from,
    to === -1 ? choices.length - 1 : to,
  ]
  ends.set(modulation, found)
  return found
}

/** How many of its setting's values a modulation moves through. */
export const modulationCount = (modulation: ModulationJSON): number => {
  const [from, to] = rangeEnds(modulation)
  return Math.abs(to - from) + 1
}

/**
 * The values a modulation moves through, from the one its CC's 0 stands
 * for to its 127's.
 */
export const modulationRange = (
  modulation: ModulationJSON,
): ModulationValue[] => {
  const choices = modulationChoices(modulation.target)
  const [from, to] = rangeEnds(modulation)
  const direction = to >= from ? 1 : -1
  return Array.from(
    { length: modulationCount(modulation) },
    (_, index) => choices[from + index * direction],
  )
}

const clampCC = (value: number) => Math.min(127, Math.max(0, value))

// Which of `count` values a CC value stands for. They are spread evenly, the
// first at 0 and the last at 127, and a CC value between two goes to the
// nearer.
const placeOf = (cc: number, count: number) =>
  count <= 1 ? 0 : Math.round((clampCC(cc) / 127) * (count - 1))

const ccOfPlace = (place: number, count: number) =>
  count <= 1 ? 0 : Math.round((place * 127) / (count - 1))

/** The setting's value that a CC value stands for. */
export const modulationValueAt = (
  modulation: ModulationJSON,
  cc: number,
): ModulationValue => {
  const [from, to] = rangeEnds(modulation)
  const place = placeOf(cc, modulationCount(modulation))
  return modulationChoices(modulation.target)[
    from + (to >= from ? place : -place)
  ]
}

/**
 * The CC value that stands for one of the setting's values. One outside the
 * modulation's range stands for the nearer end of it.
 */
export const modulationCC = (
  modulation: ModulationJSON,
  value: ModulationValue,
): number => {
  const [from, to] = rangeEnds(modulation)
  const at = choiceIndex(modulationChoices(modulation.target), value)
  const low = Math.min(from, to)
  const high = Math.max(from, to)
  const within = at === -1 ? from : Math.min(high, Math.max(low, at))
  return ccOfPlace(Math.abs(within - from), modulationCount(modulation))
}

/** A CC value moved to the nearest that stands for a value exactly. */
export const snapToModulation = (
  modulation: ModulationJSON,
  cc: number,
): number => {
  const count = modulationCount(modulation)
  return ccOfPlace(placeOf(cc, count), count)
}

/** Each value a modulation moves through, and the CC value standing for it. */
export const modulationStops = (
  modulation: ModulationJSON,
): { value: ModulationValue; cc: number }[] => {
  const range = modulationRange(modulation)
  return range.map((value, place) => ({
    value,
    cc: ccOfPlace(place, range.length),
  }))
}

// the voice a target belongs to, if it belongs to one
const voiceOf = (target: ModulationTarget) =>
  "voice" in target ? target.voice : null

// the dot a target belongs to, if it is a dot's
const dotOf = (target: ModulationTarget) =>
  target.kind === "dot" ? target.dot : null

export const sameTarget = (a: ModulationTarget, b: ModulationTarget) =>
  a.kind === b.kind &&
  a.setting === b.setting &&
  voiceOf(a) === voiceOf(b) &&
  dotOf(a) === dotOf(b)

/** The modulation a setting has, if any. */
export const modulationOf = (
  patch: PatchJSON,
  target: ModulationTarget,
): ModulationJSON | undefined =>
  modulationLookup(patch.modulations).firstByTarget.get(
    modulationTargetKey(target),
  )

/** The modulation a CC drives, if any. */
export const modulationForCC = (
  patch: Pick<PatchJSON, "modulations">,
  cc: number,
): ModulationJSON | undefined =>
  modulationLookup(patch.modulations).firstByCC.get(cc)

/**
 * The value a setting has of its own, which a step without its CC plays.
 * An action has none in the patch: its button has it, off until pressed.
 */
export const settingValue = (
  patch: PatchJSON,
  target: ModulationTarget,
): ModulationValue => {
  if (target.kind === "action") {
    return false
  }
  if (target.kind === "voice") {
    const voice = patch.voices[target.voice]
    return isRhythmSetting(target.setting)
      ? ownRhythmValue(voice, target.setting)
      : voice[target.setting]
  }
  if (target.kind === "dot") {
    return patch.voices[target.voice].pattern[target.dot][target.setting]
  }
  switch (target.setting) {
    case "size":
    case "direction":
    case "transposeAmt":
    case "maxNotesPerStep":
      return patch[target.setting]
    case "loop":
      return patch.loop.mode
    case "syncVoices":
      return patch.syncVoices
    case "pace":
      return patch.pace
    case "transposeFit":
      return patch.transposeFit
    case "tonic":
      return patch.scale?.tonic ?? 0
    case "scale":
      return patch.scale?.name ?? null
  }
}

/**
 * A modulation of a setting as it starts: across all of the setting's
 * values — but for a scale the patch has, its scales without none, so the
 * envelope can't take it away by accident; and for a Preset, only as far as
 * the last preset the patch has, not into custom slots it doesn't hold.
 */
export const defaultModulation = (
  patch: PatchJSON,
  target: ModulationTarget,
  cc: number,
): ModulationJSON => {
  const choices =
    target.kind === "voice" && target.setting === "preset"
      ? heldPresetChoices(patch.customPresets)
      : modulationChoices(target)
  const from =
    target.kind === "sequencer" &&
    target.setting === "scale" &&
    patch.scale !== null
      ? choices[1]
      : choices[0]
  return { target, cc, from, to: choices[choices.length - 1] }
}

/** Whether a modulation's range holds one of its setting's values. */
export const inModulationRange = (
  modulation: ModulationJSON,
  value: ModulationValue,
): boolean => {
  const [from, to] = rangeEnds(modulation)
  const at = choiceIndex(modulationChoices(modulation.target), value)
  return at >= Math.min(from, to) && at <= Math.max(from, to)
}

/**
 * The CC a new modulation is offered: the first undefined controller that
 * nothing in the patch uses yet — no modulation, no step's envelope and no
 * mod output that is on. Failing that, the first no other modulation has.
 */
export const nextModulationCC = (patch: PatchJSON): number => {
  const modulated = new Set(patch.modulations.map(({ cc }) => cc))
  const used = new Set([
    ...modulated,
    ...patch.steps.flatMap((step) => step.envelopes.map(({ cc }) => cc)),
    ...patch.modOuts.filter(({ enabled }) => enabled).map(({ cc }) => cc),
  ])
  return (
    UNDEFINED_CCS.find((cc) => !used.has(cc)) ??
    UNDEFINED_CCS.find((cc) => !modulated.has(cc)) ??
    UNDEFINED_CCS[0]
  )
}

// What a step's envelope for `cc` sends `time` beats in, or null where the
// step has none. The first envelope for it counts, whatever its channel.
const envelopeCC = (
  step: StepJSON,
  cc: number,
  time: number,
): number | null => {
  const envelope = envelopeLookup(step.envelopes).firstByCC.get(cc)
  const exact =
    envelope === undefined
      ? null
      : valueAt(envelope.points, time, envelopeShape(envelope))
  return exact === null ? null : Math.round(exact)
}

// A voice as each set of Euclidean values plays it, for as long as the
// voice is: withEuclidValues redraws dots, which the engine would otherwise
// do at every dot. The key is the values in modulation order.
const rhythmVoices = new WeakMap<VoiceJSON, Map<string, VoiceJSON>>()

/**
 * A voice's dots as `step`'s Euclidean Hits, Length and Rotate draw them,
 * with the length they take: the voice itself unless the step drives one to
 * a value its dots aren't (see rhythmModulation.ts for the rule). Read as
 * the step lands, so it holds for the whole step. Its Preset is read dot by
 * dot instead (presetValue, modulatedDot).
 */
export const rhythmVoice = (
  patch: PatchJSON,
  voice: VoiceIndex,
  step: StepIndex,
): VoiceJSON => {
  const own = patch.voices[voice]
  const modulations = modulationLookup(patch.modulations).euclids[voice]
  if (modulations.length === 0) {
    return own
  }
  let values: EuclidValues | undefined
  for (const modulation of modulations) {
    const { target } = modulation
    const cc = envelopeCC(patch.steps[step], modulation.cc, 0)
    if (
      cc !== null &&
      target.kind === "voice" &&
      isEuclidSetting(target.setting)
    ) {
      values ??= {}
      values[target.setting] = modulationValueAt(modulation, cc)
    }
  }
  if (values === undefined) {
    return own
  }
  const key = JSON.stringify(values)
  let known = rhythmVoices.get(own)
  if (known === undefined) {
    known = new Map()
    rhythmVoices.set(own, known)
  }
  let played = known.get(key)
  if (played === undefined) {
    played = withEuclidValues(own, values)
    known.set(key, played)
  }
  return played
}

/**
 * Where a voice's Preset envelope on `step` is read for a dot starting
 * `time` beats in: there, within one loop of the voice's pattern from the
 * step's start (presetLoopBeats), and at the step's start after it — the
 * automation back at its starting value (rhythmModulation.ts).
 */
export const presetTime = (
  patch: PatchJSON,
  voice: VoiceIndex,
  step: StepIndex,
  time: number,
): number =>
  time < presetLoopBeats(modulatedVoice(patch, voice, step, 0)) ? time : 0

/**
 * The value a voice's Preset envelope on `step` has for a dot starting
 * `time` beats in (presetTime), or undefined where the voice's Preset isn't
 * modulated or the step has no envelope for its CC.
 */
export const presetValue = (
  patch: PatchJSON,
  voice: VoiceIndex,
  step: StepIndex,
  time: number,
): ModulationValue | undefined => {
  const modulation = modulationLookup(patch.modulations).presets[voice]
  if (
    modulation === undefined ||
    !envelopeLookup(patch.steps[step].envelopes).firstByCC.has(modulation.cc)
  ) {
    return undefined
  }
  const cc = envelopeCC(
    patch.steps[step],
    modulation.cc,
    presetTime(patch, voice, step, time),
  )
  return cc === null ? undefined : modulationValueAt(modulation, cc)
}

/**
 * A voice's settings `time` beats into `step`: its own, but for any a
 * modulation drives there — where the step has an envelope for its CC, the
 * value that stands for. Its Euclidean rhythm comes first (rhythmVoice), so
 * a step driving its pattern length too has the last word. Its Preset
 * changes dots only (modulatedDot), never these.
 */
export const modulatedVoice = (
  patch: PatchJSON,
  voice: VoiceIndex,
  step: StepIndex,
  time: number,
): VoiceJSON => {
  let settings = rhythmVoice(patch, voice, step)
  for (const modulation of modulationLookup(patch.modulations).voices[voice]) {
    const { target } = modulation
    if (target.kind !== "voice") {
      continue
    }
    const cc = envelopeCC(patch.steps[step], modulation.cc, time)
    if (cc !== null) {
      settings = {
        ...settings,
        [target.setting]: modulationValueAt(modulation, cc),
      }
    }
  }
  return settings
}

/**
 * Whether a voice plays anywhere in the patch: it is on, or a step's
 * envelope switches it on. An envelope reaches no CC value beyond its
 * points', and Enable has only off and on, so a point says it.
 */
export const voiceSwitchedOn = (patch: PatchJSON, voice: VoiceIndex) => {
  if (patch.voices[voice].enabled) {
    return true
  }
  const modulation = modulationOf(patch, {
    kind: "voice",
    voice,
    setting: "enabled",
  })
  return (
    modulation !== undefined &&
    patch.steps.some((step) =>
      envelopeLookup(step.envelopes)
        .firstByCC.get(modulation.cc)
        ?.points.some(
          ({ value }) =>
            modulationValueAt(modulation, Math.round(value)) === true,
        ),
    )
  )
}

/** The sequencer's settings that can be modulated. */
export interface SequencerSettings {
  size: number
  direction: Direction
  loop: LoopMode
  transposeAmt: number
  maxNotesPerStep: number
  pace: PaceId
  scale: ScaleJSON | null
  transposeFit: ScaleFit
  syncVoices: boolean
}

/**
 * The sequencer's settings `time` beats into `step`, as modulatedVoice has
 * a voice's. The voices fit their notes to a scale a modulation moves to as
 * they do to the patch's own.
 */
export const modulatedSequencer = (
  patch: PatchJSON,
  step: StepIndex,
  time: number,
): SequencerSettings => {
  const settings: SequencerSettings = {
    size: patch.size,
    direction: patch.direction,
    loop: patch.loop.mode,
    transposeAmt: patch.transposeAmt,
    maxNotesPerStep: patch.maxNotesPerStep,
    pace: patch.pace,
    scale: patch.scale,
    transposeFit: patch.transposeFit,
    syncVoices: patch.syncVoices,
  }
  // the scale's tonic and name, where a step moves either
  let tonic = patch.scale?.tonic
  let name: string | null | undefined = patch.scale?.name
  for (const modulation of modulationLookup(patch.modulations).sequencer) {
    const { target } = modulation
    if (target.kind !== "sequencer") {
      continue
    }
    const cc = envelopeCC(patch.steps[step], modulation.cc, time)
    if (cc === null) {
      continue
    }
    const value = modulationValueAt(modulation, cc)
    if (target.setting === "tonic") {
      tonic = value as number
    } else if (target.setting === "scale") {
      name = value as string | null
    } else if (target.setting === "pace") {
      settings.pace = value as PaceId
    } else if (target.setting === "transposeFit") {
      settings.transposeFit = value as ScaleFit
    } else if (target.setting === "direction") {
      settings.direction = value as Direction
    } else if (target.setting === "loop") {
      settings.loop = value as LoopMode
    } else if (target.setting === "syncVoices") {
      settings.syncVoices = value as boolean
    } else {
      settings[target.setting] = value as number
    }
  }
  settings.scale = movedScale(patch.scale, tonic, name)
  return settings
}

/**
 * The patch's scale as a step moves its tonic, its name, or both: a name of
 * null is none; a name the Scale field offers is that scale, at the tonic;
 * a tonic alone moves the scale the patch has, whatever it is, and has
 * nothing to move without one.
 */
export const movedScale = (
  scale: ScaleJSON | null,
  tonic: number | undefined,
  name: string | null | undefined,
): ScaleJSON | null => {
  if (name === (scale?.name ?? null)) {
    return scale === null || tonic === scale.tonic
      ? scale
      : { ...scale, tonic: tonic ?? scale.tonic }
  }
  return name === null || name === undefined
    ? null
    : sequencerScale({ tonic: tonic ?? 0, name }, scale?.fit ?? "up")
}

/**
 * A voice's dot `time` beats into `step`: as the step's Euclidean values
 * draw it (rhythmVoice), or its Preset envelope where the dot starts
 * (presetValue, presetDot), its options as the step's envelopes drive them;
 * null where nothing drives any of that, and the dot plays as the pattern
 * has it.
 */
export const modulatedDot = (
  patch: PatchJSON,
  voice: VoiceIndex,
  dot: number,
  step: StepIndex,
  time: number,
): PatternStepJSON | null => {
  const own = patch.voices[voice]
  const drawn = rhythmVoice(patch, voice, step)
  const preset = presetValue(patch, voice, step, time)
  const rhythm =
    (preset === undefined
      ? null
      : presetDot(own, preset, dot, patch.customPresets)) ??
    (drawn === own ? null : drawn.pattern[dot])
  const modulations = modulationLookup(patch.modulations).dots.get(
    dotKey(voice, dot),
  )
  if (modulations === undefined) {
    return rhythm
  }
  let settings = rhythm ?? own.pattern[dot]
  for (const modulation of modulations) {
    const { target } = modulation
    if (target.kind !== "dot") {
      continue
    }
    const cc = envelopeCC(patch.steps[step], modulation.cc, time)
    if (cc !== null) {
      settings = {
        ...settings,
        [target.setting]: modulationValueAt(modulation, cc),
      }
    }
  }
  return settings
}

/**
 * Whether a step has an action on, `time` beats in: where it has an
 * envelope for the action's CC, as that has it; elsewhere undefined, and
 * the action is as its button is.
 */
export const modulatedAction = (
  patch: PatchJSON,
  step: StepIndex,
  time: number,
  target: ActionTarget,
): boolean | undefined => {
  const modulation = modulationOf(patch, target)
  const cc =
    modulation === undefined
      ? null
      : envelopeCC(patch.steps[step], modulation.cc, time)
  return modulation === undefined || cc === null
    ? undefined
    : (modulationValueAt(modulation, cc) as boolean)
}

/**
 * How long a step lasts: the sequencer's pace as the step lands, where a
 * modulation's envelope on it may have changed it.
 */
export const stepPace = (patch: PatchJSON, step: StepIndex): PaceId =>
  modulatedSequencer(patch, step, 0).pace

/** A setting a step's envelope drives, as it has it at one moment. */
export interface ModulatedSetting {
  target: ModulationTarget
  // the CC and the value its envelope sends there
  cc: number
  ccValue: number
  // the setting's value that stands for
  value: ModulationValue
}

/**
 * Every setting `step` modulates, `time` beats in, and what it has them at:
 * those with an envelope for their CC on the step. The sequencer's pace,
 * Sync voices, a voice's Sync and its Euclidean settings are as the step
 * landed, since that is the only time they are read; a voice's Preset as a
 * dot starting then reads it (presetTime).
 */
export const modulatedSettings = (
  patch: PatchJSON,
  step: StepIndex,
  time: number,
): ModulatedSetting[] =>
  patch.modulations.flatMap((modulation) => {
    const { target, cc } = modulation
    const landed =
      (target.kind === "sequencer" &&
        (target.setting === "pace" || target.setting === "syncVoices")) ||
      target.setting === "sync" ||
      (target.kind === "voice" && isEuclidSetting(target.setting))
    const read =
      target.kind === "voice" && target.setting === "preset"
        ? presetTime(patch, target.voice, step, time)
        : landed
          ? 0
          : time
    const ccValue = envelopeCC(patch.steps[step], cc, read)
    return ccValue === null
      ? []
      : [
          {
            target,
            cc,
            ccValue,
            value: modulationValueAt(modulation, ccValue),
          },
        ]
  })
