// Version 3 of a patch file, and 2 of a patterns file, renamed Shift to
// Transpose, and a voice's Offset to its own Transpose. A file from before
// is read under the new names before it is checked — and only such a file,
// so the old names are free for settings of their own.

import { modulationChoices, risingModulation } from "../entities/modulation"
import { ModulationJSON, ModulationValue } from "../entities/types"

type Names = ReadonlyMap<string, string>

const SEQUENCER: Names = new Map([
  ["shiftAmt", "transposeAmt"],
  ["shiftFit", "transposeFit"],
])
const VOICE: Names = new Map([
  ["offset", "transposeAmt"],
  ["offsetFit", "transposeFit"],
])
const ACTION: Names = new Map([["shift", "transpose"]])

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

// `value` with each key `names` has under its new name
const withKeys = (value: unknown, names: Names): unknown =>
  isObject(value)
    ? Object.fromEntries(
        Object.entries(value).map(([key, each]) => [
          names.get(key) ?? key,
          each,
        ]),
      )
    : value

// a modulation's target, the setting it names as it is named now
const withTarget = (target: unknown): unknown => {
  if (!isObject(target) || typeof target.setting !== "string") {
    return target
  }
  const names =
    target.kind === "voice"
      ? VOICE
      : target.kind === "sequencer"
        ? SEQUENCER
        : target.kind === "action"
          ? ACTION
          : undefined
  const setting = names?.get(target.setting)
  return setting === undefined ? target : { ...target, setting }
}

/** A voice from a file before the renaming, under today's names. */
export const renamedVoice = (voice: unknown): unknown => withKeys(voice, VOICE)

/** A patch from a file before the renaming, under today's names. */
export const renamedPatch = (patch: unknown): unknown => {
  const renamed = withKeys(patch, SEQUENCER)
  if (!isObject(renamed)) {
    return renamed
  }
  const { voices, modulations } = renamed
  return {
    ...renamed,
    ...(Array.isArray(voices) && { voices: voices.map(renamedVoice) }),
    ...(Array.isArray(modulations) && {
      modulations: modulations.map((modulation) =>
        isObject(modulation)
          ? { ...modulation, target: withTarget(modulation.target) }
          : modulation,
      ),
    }),
  }
}

// Version 4 of a patch file took a jump's chance out of its rules and gave
// every jump a probability of its own. It also dropped Last and Not last,
// which followed whatever jump came before anywhere in the sequence; a jump
// with either is taken every time.
const withProbability = (jump: unknown): unknown => {
  if (!isObject(jump) || "probability" in jump) {
    return jump
  }
  const { rule } = jump
  if (isObject(rule) && rule.kind === "chance") {
    return { ...jump, rule: { kind: "always" }, probability: rule.pct }
  }
  return isObject(rule) && (rule.kind === "last" || rule.kind === "notLast")
    ? { ...jump, rule: { kind: "always" }, probability: 100 }
    : { ...jump, probability: 100 }
}

/** A patch from a file before version 4, its jumps' chances as probabilities. */
export const withJumpProbabilities = (patch: unknown): unknown =>
  isObject(patch) && Array.isArray(patch.steps)
    ? {
        ...patch,
        steps: patch.steps.map((step) =>
          isObject(step) ? { ...step, jump: withProbability(step.jump) } : step,
        ),
      }
    : patch

// Version 4 of a patch file split a scale's modulation in two: the scale's
// tonic and its name, each driven on its own. One from before moved between
// scales at tonics; it keeps the names it ran between, as the Scale's.
const scaleName = (value: unknown): unknown =>
  isObject(value) && typeof value.name === "string" ? value.name : value

/** A patch from a file before version 4, its scale modulation by name. */
export const withScaleNames = (patch: unknown): unknown =>
  isObject(patch) && Array.isArray(patch.modulations)
    ? {
        ...patch,
        modulations: patch.modulations.map((modulation) =>
          isObject(modulation) &&
          isObject(modulation.target) &&
          modulation.target.kind === "sequencer" &&
          modulation.target.setting === "scale"
            ? {
                ...modulation,
                from: scaleName(modulation.from),
                to: scaleName(modulation.to),
              }
            : modulation,
        ),
      }
    : patch

// Version 5 of a patch file stopped a CC driving a dot's accent or its
// velocity, which are set on the dot alone. A modulation of either, from
// before, goes; its CC's envelopes stay, sending the CC as any other does.
const DROPPED_DOT_SETTINGS = new Set(["accent", "velocity"])

const droppedDotModulation = (modulation: unknown): boolean =>
  isObject(modulation) &&
  isObject(modulation.target) &&
  modulation.target.kind === "dot" &&
  typeof modulation.target.setting === "string" &&
  DROPPED_DOT_SETTINGS.has(modulation.target.setting)

/** A patch from a file before version 5, without dot accent or velocity modulations. */
export const withoutDotAccentOrVelocity = (patch: unknown): unknown =>
  isObject(patch) && Array.isArray(patch.modulations)
    ? {
        ...patch,
        modulations: patch.modulations.filter(
          (modulation) => !droppedDotModulation(modulation),
        ),
      }
    : patch

// Version 7 of a patch file, and 4 of a patterns file, renamed a voice's
// Length, how long each of its notes sounds, to its Gate. A file from
// before is read under the new name before it is checked — and only such a
// file, so the old name is free for a setting of its own.
const GATE: Names = new Map([["length", "gate"]])

/** A voice from a file before version 7 (patterns: 4), its Length as its Gate. */
export const withGate = (voice: unknown): unknown => withKeys(voice, GATE)

/** A patch from a file before version 7, each voice's Length as its Gate. */
export const withGates = (patch: unknown): unknown => {
  if (!isObject(patch)) {
    return patch
  }
  const { voices, modulations } = patch
  return {
    ...patch,
    ...(Array.isArray(voices) && { voices: voices.map(withGate) }),
    ...(Array.isArray(modulations) && {
      modulations: modulations.map((modulation) =>
        isObject(modulation) &&
        isObject(modulation.target) &&
        modulation.target.kind === "voice" &&
        modulation.target.setting === "length"
          ? { ...modulation, target: { ...modulation.target, setting: "gate" } }
          : modulation,
      ),
    }),
  }
}

// Version 9 of a patch file made a voice's Preset modulation and its
// Euclidean Hits, Length and Rotate ones exclude each other
// (rhythmModulation.ts). A voice that had both keeps its Preset's; the
// Euclidean ones go, and their CCs' envelopes stay as plain CC envelopes.
const EUCLID_SETTINGS = new Set(["euclidHits", "euclidLength", "euclidRotate"])

const voiceSetting = (modulation: unknown) =>
  isObject(modulation) &&
  isObject(modulation.target) &&
  modulation.target.kind === "voice"
    ? { voice: modulation.target.voice, setting: modulation.target.setting }
    : null

/** A patch from a file before version 9, a voice's Euclidean modulations gone where its Preset is modulated. */
export const withoutEuclidBesidePreset = (patch: unknown): unknown => {
  if (!isObject(patch) || !Array.isArray(patch.modulations)) {
    return patch
  }
  const presets = new Set(
    patch.modulations.flatMap((modulation) => {
      const target = voiceSetting(modulation)
      return target?.setting === "preset" ? [target.voice] : []
    }),
  )
  return {
    ...patch,
    modulations: patch.modulations.filter((modulation) => {
      const target = voiceSetting(modulation)
      return !(
        target !== null &&
        typeof target.setting === "string" &&
        EUCLID_SETTINGS.has(target.setting) &&
        presets.has(target.voice)
      )
    }),
  }
}

/** Whether `json` is a file saved before `version`, as far as it says. */
export const savedBefore = (
  json: unknown,
  version: number,
): json is Record<string, unknown> =>
  isObject(json) && typeof json.version === "number" && json.version < version

// Version 11 of a patch file stopped a CC driving the sequencer's size,
// direction, loop, scale, tonic, transpose or recording fit: set once and
// left, so a step moving them had no use. A modulation of any, from before,
// goes; its CC's envelopes stay, sending the CC as any other does.
const DROPPED_SEQUENCER_SETTINGS = new Set([
  "size",
  "direction",
  "loop",
  "scale",
  "tonic",
  "transposeAmt",
  "transposeFit",
])

const droppedSequencerModulation = (modulation: unknown): boolean =>
  isObject(modulation) &&
  isObject(modulation.target) &&
  modulation.target.kind === "sequencer" &&
  typeof modulation.target.setting === "string" &&
  DROPPED_SEQUENCER_SETTINGS.has(modulation.target.setting)

/** A patch from a file before version 11, without modulations of the sequencer's size, direction, loop, scale, tonic, transpose or recording fit. */
export const withoutSequencerAutomation = (patch: unknown): unknown =>
  isObject(patch) && Array.isArray(patch.modulations)
    ? {
        ...patch,
        modulations: patch.modulations.filter(
          (modulation) => !droppedSequencerModulation(modulation),
        ),
      }
    : patch

// Version 12 of a patch file made every modulation run low to high, From at
// the CC's 0 and To at its 127, so an envelope's line goes up as the value
// does. A pace counts by its length and a probability by its number, both of
// which used to run the other way, as their fields list them. A range from
// before that falls in this order has its ends swapped and each of its CC's
// points turned over, so every step plays the value it played.
const isRangeValue = (value: unknown): value is ModulationValue =>
  value === null ||
  typeof value === "boolean" ||
  typeof value === "string" ||
  (typeof value === "number" && Number.isFinite(value))

const fallingRange = (modulation: unknown): boolean => {
  if (
    !isObject(modulation) ||
    !isObject(modulation.target) ||
    typeof modulation.target.kind !== "string" ||
    typeof modulation.target.setting !== "string" ||
    !isRangeValue(modulation.from) ||
    !isRangeValue(modulation.to)
  ) {
    return false
  }
  const json = modulation as unknown as ModulationJSON
  // Leave malformed values and unknown settings for the schema to reject.
  // Prototype keys in the dot-choice table are objects/functions, not choices.
  if (!Array.isArray(modulationChoices(json.target))) {
    return false
  }
  return risingModulation(json) !== json
}

/** A patch from a file before version 12, each modulation running low to high. */
export const withRisingModulations = (patch: unknown): unknown => {
  if (
    !isObject(patch) ||
    !Array.isArray(patch.modulations) ||
    !patch.modulations.some(fallingRange)
  ) {
    return patch
  }
  const turned = new Set(
    (patch.modulations as unknown[])
      .filter(fallingRange)
      .map((modulation) => (modulation as ModulationJSON).cc),
  )
  const turnedOver = (envelope: unknown): unknown =>
    isObject(envelope) &&
    turned.has(envelope.cc as number) &&
    Array.isArray(envelope.points)
      ? {
          ...envelope,
          points: envelope.points.map((point) =>
            isObject(point) && typeof point.value === "number"
              ? { ...point, value: 127 - point.value }
              : point,
          ),
        }
      : envelope
  return {
    ...patch,
    modulations: patch.modulations.map((modulation) =>
      fallingRange(modulation)
        ? risingModulation(modulation as ModulationJSON)
        : modulation,
    ),
    steps: Array.isArray(patch.steps)
      ? patch.steps.map((step) =>
          isObject(step) && Array.isArray(step.envelopes)
            ? { ...step, envelopes: step.envelopes.map(turnedOver) }
            : step,
        )
      : patch.steps,
  }
}
