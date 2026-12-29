import {
  bySlot,
  customPresetFrom,
  nextCustomPresetId,
  withPreset,
} from "../entities/customPresets"
import {
  createDefaultPatternStep,
  createDefaultStep,
  createDefaultVoice,
} from "../entities/defaults"
import { envelopeShape } from "../entities/envelope"
import { withEuclidean } from "../entities/euclid"
import {
  modulationCC,
  modulationForCC,
  modulationOf,
  modulationValueAt,
  risingModulation,
  sameTarget,
  settingValue,
} from "../entities/modulation"
import { rhythmConflict, withPresetOnDots } from "../entities/rhythmModulation"
import { ScaleJSON } from "../entities/scale"
import { normalizeSignatures, Signature } from "../entities/signatures"
import {
  EnvelopeJSON,
  EnvelopeShape,
  JumpJSON,
  MAX_NOTES_PER_STEP,
  ModOutJSON,
  ModSource,
  ModulationJSON,
  ModulationTarget,
  PatchJSON,
  PatternStepJSON,
  StepIndex,
  StepJSON,
  StepState,
  VoiceJSON,
} from "../entities/types"
import { velocityToDot } from "../entities/velocity"
import { PatternTransform, transformDots } from "./patternTransforms"

const clampNote = (note: number) => Math.min(127, Math.max(0, Math.round(note)))

// A modulation's envelopes go out like any step's CC, on channel 1; the
// channel plays no part in what they modulate.
const MODULATION_CHANNEL = 1

/**
 * Edits to a patch. Each returns a new patch and leaves the old one untouched,
 * which keeps undo snapshots cheap: a snapshot is just a reference.
 */

export const setSequencer = (
  patch: PatchJSON,
  changes: Partial<PatchJSON>,
): PatchJSON => ({ ...patch, ...changes })

export const setVoice = (
  patch: PatchJSON,
  index: number,
  changes: Partial<VoiceJSON>,
): PatchJSON => ({
  ...patch,
  voices: patch.voices.map((voice, current) =>
    current === index ? { ...voice, ...changes } : voice,
  ),
})

/**
 * The channel a voice takes when asked for `wanted`: that one, or, where
 * another voice already plays on it, the next free one onward in the
 * direction it was moved. No two voices share a channel, so each keeps a
 * Velocity lane of its own; with nothing free that way it stays put.
 */
export const freeVoiceChannel = (
  patch: PatchJSON,
  voiceIndex: number,
  wanted: number,
): number => {
  const current = patch.voices[voiceIndex].channel
  const taken = new Set(
    patch.voices
      .filter((_, index) => index !== voiceIndex)
      .map((voice) => voice.channel),
  )
  const direction = wanted < current ? -1 : 1
  for (
    let channel = Math.min(16, Math.max(1, wanted));
    channel >= 1 && channel <= 16;
    channel += direction
  ) {
    if (!taken.has(channel)) {
      return channel
    }
  }
  return current
}

export const setPatternStep = (
  patch: PatchJSON,
  voiceIndex: number,
  dotIndex: number,
  changes: Partial<PatternStepJSON>,
): PatchJSON =>
  setVoice(patch, voiceIndex, {
    pattern: patch.voices[voiceIndex].pattern.map((dot, current) =>
      current === dotIndex ? { ...dot, ...changes } : dot,
    ),
  })

/**
 * Sets the velocity a dot plays at, as drawn in the velocity lane: an accent
 * where it lands on or near one, the dot's own velocity anywhere else.
 */
export const setDotVelocity = (
  patch: PatchJSON,
  voiceIndex: number,
  dotIndex: number,
  velocity: number,
  accentAmount: number,
): PatchJSON =>
  setPatternStep(
    patch,
    voiceIndex,
    dotIndex,
    velocityToDot(patch.voices[voiceIndex].velocity, accentAmount, velocity),
  )

export const togglePatternStep = (
  patch: PatchJSON,
  voiceIndex: number,
  dotIndex: number,
): PatchJSON =>
  setPatternStep(patch, voiceIndex, dotIndex, {
    on: !patch.voices[voiceIndex].pattern[dotIndex].on,
  })

export type PatternEdit =
  | "shift-left"
  | "shift-right"
  | "swap-left"
  | "swap-right"
  | "insert-before"
  | "insert-after"

/** Rearrange complete dots, including their playback options, within a voice. */
export const editPattern = (
  patch: PatchJSON,
  voiceIndex: number,
  dotIndex: number,
  action: PatternEdit,
): PatchJSON => {
  const voice = patch.voices[voiceIndex]
  const length = voice.patternLength
  if (dotIndex < 0 || dotIndex >= length) return patch

  const pattern = [...voice.pattern]
  if (action === "shift-right") {
    const last = pattern[length - 1]
    for (let index = length - 1; index > 0; index--) {
      pattern[index] = pattern[index - 1]
    }
    pattern[0] =
      length < pattern.length
        ? last
        : { ...createDefaultPatternStep(), on: false }
  } else if (action === "shift-left") {
    const first = pattern[0]
    for (let index = 0; index < length - 1; index++) {
      pattern[index] = pattern[index + 1]
    }
    pattern[length - 1] =
      length < pattern.length
        ? first
        : { ...createDefaultPatternStep(), on: false }
  } else if (action === "swap-left" || action === "swap-right") {
    const other = dotIndex + (action === "swap-left" ? -1 : 1)
    if (other < 0 || other >= length) return patch
    ;[pattern[dotIndex], pattern[other]] = [pattern[other], pattern[dotIndex]]
  } else {
    const at = dotIndex + (action === "insert-after" ? 1 : 0)
    if (at >= pattern.length) return patch
    pattern.splice(at, 0, { ...createDefaultPatternStep(), on: false })
    pattern.length = voice.pattern.length
    return setVoice(patch, voiceIndex, {
      pattern,
      patternLength: Math.min(length + 1, pattern.length),
    })
  }
  return setVoice(patch, voiceIndex, { pattern })
}

export const setStep = (
  patch: PatchJSON,
  index: StepIndex,
  changes: Partial<StepJSON>,
): PatchJSON => ({
  ...patch,
  steps: patch.steps.map((step, current) =>
    current === index ? { ...step, ...changes } : step,
  ),
})

/**
 * Notes keep the order they were put in, so editing one never shuffles the
 * rows under the pointer; the engine sorts them when it reads a step. They
 * are unique, clamped to the MIDI range, and capped at 16 — what a file from
 * before the count was fixed may carry. The engine reads the lowest
 * NOTES_PER_STEP of them, so the extras are kept but never sound.
 */
export const setStepNotes = (
  patch: PatchJSON,
  index: StepIndex,
  notes: number[],
): PatchJSON =>
  setStep(patch, index, {
    notes: [...new Set(notes.map(clampNote))].slice(0, MAX_NOTES_PER_STEP),
  })

/**
 * The first pitch from `target` the step doesn't hold yet, carrying on the
 * way `direction` goes, or null when the keyboard runs out first.
 */
const freePitch = (
  taken: (pitch: number) => boolean,
  target: number,
  direction: 1 | -1,
): number | null => {
  let free = target
  while (taken(free)) {
    free += direction
    if (free < 0 || free > 127) {
      return null
    }
  }
  return free
}

/**
 * A note past the step's limit would never sound, so it is refused. Moved up
 * to the next free pitch if the step already holds it. A scale doesn't hold
 * an edit to it; a note outside it is only marked.
 */
export const addStepNote = (
  patch: PatchJSON,
  index: StepIndex,
  note: number,
): PatchJSON => {
  const notes = patch.steps[index].notes
  if (notes.length >= patch.maxNotesPerStep) {
    return patch
  }
  const free = freePitch((pitch) => notes.includes(pitch), clampNote(note), 1)
  return free === null ? patch : setStepNotes(patch, index, [...notes, free])
}

/**
 * Moving a note onto a pitch the step already holds would merge the two, so
 * it carries on in the same direction to the next free pitch instead. With no
 * free pitch left in that direction, the note stays where it is.
 */
export const setStepNote = (
  patch: PatchJSON,
  index: StepIndex,
  position: number,
  note: number,
): PatchJSON => {
  const notes = patch.steps[index].notes
  const isTaken = (pitch: number) =>
    notes.some(
      (existing, current) => current !== position && existing === pitch,
    )

  const target = clampNote(note)
  const direction = target < notes[position] ? -1 : 1
  const free = freePitch(isTaken, target, direction)
  if (free === null) {
    return patch
  }

  return setStepNotes(
    patch,
    index,
    notes.map((existing, current) => (current === position ? free : existing)),
  )
}

export const removeStepNote = (
  patch: PatchJSON,
  index: StepIndex,
  position: number,
): PatchJSON =>
  setStepNotes(
    patch,
    index,
    patch.steps[index].notes.filter((_, current) => current !== position),
  )

export const transposeStep = (
  patch: PatchJSON,
  index: StepIndex,
  semitones: number,
): PatchJSON =>
  setStepNotes(
    patch,
    index,
    patch.steps[index].notes.map((note) => note + semitones),
  )

/**
 * The scale the patch is in, or none. The notes the steps hold are let be:
 * those outside it are only marked, and the scale's `fit` waits for the
 * notes imported.
 */
export const setScale = (
  patch: PatchJSON,
  scale: ScaleJSON | null,
): PatchJSON => ({ ...patch, scale })

// Unique across the patch, so an envelope keeps its identity when its step
// is copied elsewhere.
export const nextEnvelopeId = (patch: PatchJSON): number =>
  patch.steps.reduce(
    (highest, step) =>
      step.envelopes.reduce(
        (id, envelope) => Math.max(id, envelope.id),
        highest,
      ),
    0,
  ) + 1

// Brightness first, as the first CC added always was; after that the next
// number the step isn't already using on that channel.
const FIRST_CC = 74

export const nextFreeCC = (step: StepJSON, channel: number): number => {
  const used = new Set(
    step.envelopes
      .filter((envelope) => envelope.channel === channel)
      .map((envelope) => envelope.cc),
  )
  for (let offset = 0; offset < 128; offset++) {
    const cc = (FIRST_CC + offset) % 128
    if (!used.has(cc)) {
      return cc
    }
  }
  return FIRST_CC
}

// A new envelope steps unless it is given a shape.
export const addEnvelope = (
  patch: PatchJSON,
  index: StepIndex,
  envelope: Omit<EnvelopeJSON, "id">,
): PatchJSON =>
  setStep(patch, index, {
    envelopes: [
      ...patch.steps[index].envelopes,
      { shape: "steps", ...envelope, id: nextEnvelopeId(patch) },
    ],
  })

export const updateEnvelope = (
  patch: PatchJSON,
  index: StepIndex,
  id: number,
  changes: Partial<Omit<EnvelopeJSON, "id">>,
): PatchJSON =>
  setStep(patch, index, {
    envelopes: patch.steps[index].envelopes.map((envelope) =>
      envelope.id === id ? { ...envelope, ...changes } : envelope,
    ),
  })

/**
 * What an envelope's values are, apart from the CC they go to: copied from
 * one CC lane, they paste into any other, on any step.
 */
export type EnvelopeValues = Pick<EnvelopeJSON, "points"> & {
  shape: EnvelopeShape
}

export const envelopeValues = (envelope: EnvelopeJSON): EnvelopeValues => ({
  shape: envelopeShape(envelope),
  points: envelope.points,
})

/**
 * Puts values onto a step's CC: over the envelope it has for that CC and
 * channel, or as a new one where it has none.
 */
export const pasteEnvelopeValues = (
  patch: PatchJSON,
  index: StepIndex,
  cc: number,
  channel: number,
  values: EnvelopeValues,
): PatchJSON => {
  const existing = patch.steps[index].envelopes.find(
    (envelope) => envelope.cc === cc && envelope.channel === channel,
  )
  const copy = { shape: values.shape, points: [...values.points] }
  return existing === undefined
    ? addEnvelope(patch, index, { cc, channel, ...copy })
    : updateEnvelope(patch, index, existing.id, copy)
}

/**
 * Takes an envelope off a step. Where it was the last envelope for a CC
 * that drives a setting, the modulation goes too: nothing is left driving
 * the setting.
 */
export const removeEnvelope = (
  patch: PatchJSON,
  index: StepIndex,
  id: number,
): PatchJSON => {
  const removed = patch.steps[index].envelopes.find(
    (envelope) => envelope.id === id,
  )
  const next = setStep(patch, index, {
    envelopes: patch.steps[index].envelopes.filter(
      (envelope) => envelope.id !== id,
    ),
  })
  const modulation =
    removed === undefined ? undefined : modulationForCC(next, removed.cc)
  const left = next.steps.some((step) =>
    step.envelopes.some(({ cc }) => cc === removed?.cc),
  )
  return modulation === undefined || left
    ? next
    : removeModulation(next, modulation.target)
}

export const clearStep = (patch: PatchJSON, index: StepIndex): PatchJSON =>
  setStep(patch, index, { notes: [], envelopes: [] })

/**
 * Empties the sequence: every step back to no notes, no envelopes, no jump
 * and no rest or skip, and every voice back to its default settings and
 * pattern.
 * How the patch is played — size, pace, direction, loop, tempo — is left
 * alone, since none of that is the music.
 */
export const clearPatch = (patch: PatchJSON): PatchJSON => ({
  ...patch,
  steps: patch.steps.map(() => createDefaultStep()),
  voices: patch.voices.map((_, index) => createDefaultVoice(index)),
  // the voices' modulations go with their settings; the sequencer's and
  // the actions' stay
  modulations: patch.modulations.filter(
    ({ target }) => target.kind !== "voice",
  ),
})

// Copies notes, envelopes, state and jump onto another step.
export const pasteStep = (
  patch: PatchJSON,
  index: StepIndex,
  source: StepJSON,
): PatchJSON => {
  const firstId = source.envelopes.length === 0 ? 0 : nextEnvelopeId(patch)
  return setStep(patch, index, {
    notes: [...source.notes],
    envelopes: source.envelopes.map((envelope, offset) => ({
      ...envelope,
      id: firstId + offset,
      points: envelope.points.map((point) => ({ ...point })),
    })),
    state: source.state,
    jump: { ...source.jump },
  })
}

/**
 * The steps rearranged to make or close a gap at `index`, their jumps and a
 * custom loop's end following the steps they pointed at. `moved` says where
 * a step at or past `index` now is, or null if it is gone, and a jump to one
 * that is gone is dropped. `by` is how far the loop's end moves if it is at
 * or past `index`: a step in the loop comes or goes.
 */
const shiftSteps = (
  patch: PatchJSON,
  steps: StepJSON[],
  index: StepIndex,
  moved: (step: StepIndex) => StepIndex | null,
  by: 1 | -1,
): PatchJSON => {
  const follow = (step: StepIndex | null) =>
    step === null || step < index ? step : moved(step)
  const { mode, end } = patch.loop
  return {
    ...patch,
    loop:
      mode === "custom" && end >= index
        ? {
            mode,
            end: Math.min(steps.length - 1, Math.max(0, end + by)),
          }
        : patch.loop,
    steps: steps.map((step) =>
      step.jump.dest === null && step.jump.normal === null
        ? step
        : {
            ...step,
            jump: {
              ...step.jump,
              dest: follow(step.jump.dest),
              normal: follow(step.jump.normal),
            },
          },
    ),
  }
}

/**
 * An empty step at `index`, the steps from there on each moving one along.
 * Those pushed past the grid's size are kept beyond it, as a smaller size
 * keeps any; only the last the patch can store falls off the end.
 */
export const insertStep = (patch: PatchJSON, index: StepIndex): PatchJSON => {
  const last = patch.steps.length - 1
  return shiftSteps(
    patch,
    [
      ...patch.steps.slice(0, index),
      createDefaultStep(),
      ...patch.steps.slice(index, last),
    ],
    index,
    (step) => (step < last ? step + 1 : null),
    1,
  )
}

/**
 * `count` empty steps at `index`, the steps from there on each moving along
 * by as many, as that many inserts one after another would.
 */
export const insertSteps = (
  patch: PatchJSON,
  index: StepIndex,
  count: number,
): PatchJSON =>
  Array.from({ length: count }).reduce<PatchJSON>(
    (next) => insertStep(next, index),
    patch,
  )

/**
 * Steps copied, in their order in the sequence. Along with each step goes
 * where its jumps lead when that is another of the steps copied — as its
 * position in the run — so a copy can lead to the copy of that step instead
 * of the step itself. A jump to a step outside the run, or none, is null.
 */
export interface StepClip {
  steps: readonly StepJSON[]
  within: readonly {
    dest: number | null
    normal: number | null
  }[]
}

export const clipSteps = (
  patch: PatchJSON,
  indices: readonly StepIndex[],
): StepClip => {
  const run = [...new Set(indices)].sort((a, b) => a - b)
  const position = (step: StepIndex | null) => {
    const found = step === null ? -1 : run.indexOf(step)
    return found === -1 ? null : found
  }
  const steps = run.map((index) => patch.steps[index])
  return {
    steps,
    within: steps.map(({ jump }) => ({
      dest: position(jump.dest),
      normal: position(jump.normal),
    })),
  }
}

/**
 * The copies put down from `index`, each with its own jumps: to the copy of
 * a step in the run, where it led to one, and otherwise where it led,
 * `follow`ed to wherever that step now is, or dropped if it is gone.
 */
const landSteps = (
  patch: PatchJSON,
  index: StepIndex,
  clip: StepClip,
  follow: (step: StepIndex) => StepIndex | null,
): PatchJSON => {
  const room = clip.steps.length
  const lead = (step: StepIndex | null, inside: number | null) =>
    inside !== null && inside < room
      ? index + inside
      : step === null
        ? null
        : follow(step)
  return clip.steps.reduce((next, source, offset) => {
    const at = index + offset
    const { dest, normal } = clip.within[offset]
    return setJump(pasteStep(next, at, source), at, {
      dest: lead(source.jump.dest, dest),
      normal: lead(source.jump.normal, normal),
    })
  }, patch)
}

/**
 * The first of the steps copied onto the step at `index`, in place of what it
 * held. A jump from it to itself stays a jump to itself.
 */
export const pasteStepClip = (
  patch: PatchJSON,
  index: StepIndex,
  clip: StepClip,
): PatchJSON =>
  landSteps(
    patch,
    index,
    { steps: clip.steps.slice(0, 1), within: clip.within.slice(0, 1) },
    (step) => step,
  )

/**
 * The steps copied put in at `index`, the steps from there on moving along
 * to make room, so each lands as its own copy. Copies of steps that jump to
 * one another jump to one another; a copy's jump to a step outside the run
 * goes on to that step, wherever the insert has moved it. Those the patch
 * has no room for are left out.
 */
export const pasteSteps = (
  patch: PatchJSON,
  index: StepIndex,
  clip: StepClip,
): PatchJSON => {
  const count = Math.max(
    0,
    Math.min(clip.steps.length, patch.steps.length - index),
  )
  const fitting = {
    steps: clip.steps.slice(0, count),
    within: clip.within.slice(0, count),
  }
  return landSteps(insertSteps(patch, index, count), index, fitting, (step) => {
    const moved = step < index ? step : step + count
    return moved < patch.steps.length ? moved : null
  })
}

/**
 * Takes the step at `index` out, the steps after it each moving one back so
 * no gap is left, and an empty step coming in at the end.
 */
export const deleteStep = (patch: PatchJSON, index: StepIndex): PatchJSON =>
  shiftSteps(
    patch,
    [
      ...patch.steps.slice(0, index),
      ...patch.steps.slice(index + 1),
      createDefaultStep(),
    ],
    index,
    (step) => (step === index ? null : step - 1),
    -1,
  )

/**
 * Takes each of the steps out, those after them moving back to close every
 * gap. They go from the last, so each index is still where it was named.
 */
export const deleteSteps = (
  patch: PatchJSON,
  indices: readonly StepIndex[],
): PatchJSON =>
  [...new Set(indices)]
    .sort((a, b) => b - a)
    .reduce((next, index) => deleteStep(next, index), patch)

/**
 * What Delete does to the steps selected: those in an unbroken run reaching
 * the last step (`patch.size - 1`) are cleared and stay, empty; any others are
 * taken out, those after them moving back, and the sequence is that many
 * steps shorter. Selecting every step therefore only clears. The last step
 * is either cleared or never removed, so `size` never falls below 1.
 * Steps stored past the size move back with the rest, none pushed out.
 * A custom loop's end stays within the shorter sequence.
 */
export const removeSteps = (
  patch: PatchJSON,
  indices: readonly StepIndex[],
): PatchJSON => {
  const chosen = new Set(indices.filter((index) => index < patch.size))
  let first = patch.size
  while (first > 0 && chosen.has(first - 1)) {
    first -= 1
  }
  const cleared = [...chosen].filter((index) => index >= first)
  const removed = [...chosen].filter((index) => index < first)
  const emptied = cleared.reduce((next, index) => clearStep(next, index), patch)
  const closed = deleteSteps(emptied, removed)
  const size = patch.size - removed.length
  const { mode, end } = closed.loop
  return {
    ...closed,
    size,
    loop:
      mode === "custom" && end >= size ? { mode, end: size - 1 } : closed.loop,
  }
}

export const setStepState = (
  patch: PatchJSON,
  index: StepIndex,
  state: StepState,
): PatchJSON => setStep(patch, index, { state })

export const setJump = (
  patch: PatchJSON,
  index: StepIndex,
  changes: Partial<JumpJSON>,
): PatchJSON =>
  setStep(patch, index, { jump: { ...patch.steps[index].jump, ...changes } })

export const setModOut = (
  patch: PatchJSON,
  source: ModSource,
  changes: Partial<ModOutJSON>,
): PatchJSON => ({
  ...patch,
  modOuts: patch.modOuts.map((modOut) =>
    modOut.source === source ? { ...modOut, ...changes } : modOut,
  ),
})

/**
 * Gives a setting a modulation, or changes the one it has. The envelopes it
 * already drives go with it: on to its new CC, if that changes, and to the
 * CC values that stand for the same settings in its new range — the nearer
 * end, for one the range no longer reaches — so each step plays as it did
 * wherever it can. A voice's Preset and its Euclidean settings exclude each
 * other (rhythmConflict): one can't be given a modulation while the other
 * has one, and the patch stays as it is. Ends given the wrong way round are
 * swapped, so From is always the low end.
 */
export const setModulation = (
  patch: PatchJSON,
  given: ModulationJSON,
): PatchJSON => {
  if (rhythmConflict(patch.modulations, given.target) !== undefined) {
    return patch
  }
  const modulation = risingModulation(given)
  const existing = modulationOf(patch, modulation.target)
  if (existing === undefined) {
    return { ...patch, modulations: [...patch.modulations, modulation] }
  }
  return {
    ...patch,
    modulations: patch.modulations.map((each) =>
      each === existing ? modulation : each,
    ),
    steps: patch.steps.map((step) =>
      step.envelopes.some(({ cc }) => cc === existing.cc)
        ? {
            ...step,
            envelopes: step.envelopes.map((envelope) =>
              envelope.cc === existing.cc
                ? {
                    ...envelope,
                    cc: modulation.cc,
                    points: envelope.points.map((point) => ({
                      ...point,
                      value: modulationCC(
                        modulation,
                        modulationValueAt(existing, point.value),
                      ),
                    })),
                  }
                : envelope,
            ),
          }
        : step,
    ),
  }
}

/**
 * Stops a setting's CC modulating it. Its envelopes stay, as CCs like any
 * other, so nothing drawn is lost.
 */
export const removeModulation = (
  patch: PatchJSON,
  target: ModulationTarget,
): PatchJSON => ({
  ...patch,
  modulations: patch.modulations.filter(
    (modulation) => !sameTarget(modulation.target, target),
  ),
})

/**
 * Puts a modulation's envelope on a step that hasn't one for its CC: a
 * single point at the value standing for the setting as it is, so the step
 * plays as it did until the envelope is drawn on.
 */
export const addModulationEnvelope = (
  patch: PatchJSON,
  index: StepIndex,
  target: ModulationTarget,
): PatchJSON => {
  const modulation = modulationOf(patch, target)
  if (
    modulation === undefined ||
    patch.steps[index].envelopes.some(({ cc }) => cc === modulation.cc)
  ) {
    return patch
  }
  return addEnvelope(patch, index, {
    cc: modulation.cc,
    channel: MODULATION_CHANNEL,
    points: [
      { time: 0, value: modulationCC(modulation, settingValue(patch, target)) },
    ],
  })
}

// Drops notes above the limit for good, so lowering it can be made permanent.
// It keeps the lowest ones, which are the notes the engine was playing.
export const trimStepsToLimit = (patch: PatchJSON): PatchJSON => ({
  ...patch,
  steps: patch.steps.map((step) => {
    if (step.notes.length <= patch.maxNotesPerStep) return step
    const lowest = [...step.notes]
      .sort((a, b) => a - b)
      .slice(0, patch.maxNotesPerStep)
    return {
      ...step,
      notes: step.notes
        .filter((note) => lowest.includes(note))
        .slice(0, patch.maxNotesPerStep),
    }
  }),
})

/**
 * Puts a preset on a voice: its dots, their number as the pattern length,
 * its pace and, where it has one, its rule. The preset's dots keep nothing
 * of the ones they replace, and those past its length go back to defaults.
 * With `dots` — a selection — it goes on those dots alone, each the preset's
 * dot at its place, and the length, pace and rule stay the voice's
 * (withPresetOnDots). The preset is a built-in one or one of the patch's
 * custom presets; an unknown id, or an empty slot, leaves the patch as it is.
 */
export const applyRhythmPreset = (
  patch: PatchJSON,
  voiceIndex: number,
  id: string,
  dots?: readonly number[],
): PatchJSON => {
  const voice = patch.voices[voiceIndex]
  const next =
    dots === undefined
      ? withPreset(voice, id, patch.customPresets)
      : withPresetOnDots(voice, id, dots, patch.customPresets)
  return next === voice ? patch : setVoice(patch, voiceIndex, next)
}

/**
 * Saves a voice's rhythm as a custom preset named `name` (customPresets.ts):
 * its dots as long as its pattern, and its pace, in the next slot. The patch
 * as it is with every slot held.
 */
export const saveCustomPreset = (
  patch: PatchJSON,
  voiceIndex: number,
  name: string,
): PatchJSON => {
  const custom = patch.customPresets ?? []
  const id = nextCustomPresetId(custom)
  if (id === undefined) {
    return patch
  }
  const preset = customPresetFrom(patch.voices[voiceIndex], id, name)
  return { ...patch, customPresets: bySlot([...custom, preset]) }
}

/**
 * Sets the time signature from `bar` (from 1) on, until the next change, or
 * with null removes the change at `bar`, the signature before it then
 * playing on (#457). Kept as signatures.ts normalizes it: in bar order, a
 * change to the signature already playing dropped, and no list at all once
 * it says nothing but 4/4.
 */
export const setSignature = (
  patch: PatchJSON,
  bar: number,
  signature: Signature | null,
): PatchJSON => {
  const others = (patch.signatures ?? []).filter((each) => each.bar !== bar)
  const signatures = normalizeSignatures(
    signature === null ? others : [...others, { bar, ...signature }],
  )
  const { signatures: _, ...rest } = patch
  return signatures === undefined ? rest : { ...rest, signatures }
}

/**
 * Deletes a custom preset. A Preset modulation naming its slot then plays the
 * dots as drawn there, until another preset fills it; with none left, the
 * patch has no list at all, as before it had any.
 */
export const deleteCustomPreset = (patch: PatchJSON, id: string): PatchJSON => {
  const custom = patch.customPresets ?? []
  if (!custom.some((preset) => preset.id === id)) {
    return patch
  }
  const { customPresets: _, ...rest } = patch
  const kept = custom.filter((preset) => preset.id !== id)
  return kept.length === 0 ? rest : { ...rest, customPresets: kept }
}

/**
 * Turns a voice's dots on and off as E(hits, length, rotate), with that
 * length as its pattern's, keeping every dot's options.
 */
export const setEuclidean = (
  patch: PatchJSON,
  voiceIndex: number,
  hits: number,
  length: number,
  rotate: number,
): PatchJSON =>
  setVoice(
    patch,
    voiceIndex,
    withEuclidean(patch.voices[voiceIndex], hits, length, rotate),
  )

/**
 * Reshapes a voice's played dots; see transformDots. With `dots` — a
 * selection — only those, in order, as if they were the whole pattern, each
 * result going back to a selected place: as many as were selected, so the
 * pattern's length stays (Double fills them from their first half; Halve
 * packs every other into the first half and switches the rest off).
 */
export const transformPattern = (
  patch: PatchJSON,
  voiceIndex: number,
  kind: PatternTransform,
  random: () => number = Math.random,
  dots?: readonly number[],
): PatchJSON => {
  const voice = patch.voices[voiceIndex]
  if (dots !== undefined) {
    const places = [...new Set(dots)].sort((a, b) => a - b)
    const result = transformDots(
      places.map((place) => voice.pattern[place]),
      places.length,
      kind,
      random,
    )
    const pattern = [...voice.pattern]
    places.forEach((place, index) => {
      pattern[place] = result.dots[index] ?? { ...pattern[place], on: false }
    })
    return setVoice(patch, voiceIndex, { pattern })
  }
  const result = transformDots(voice.pattern, voice.patternLength, kind, random)
  const pattern = [...voice.pattern]
  pattern.splice(0, result.dots.length, ...result.dots)
  return setVoice(patch, voiceIndex, {
    pattern,
    patternLength: result.length,
  })
}
