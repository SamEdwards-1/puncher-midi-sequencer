import {
  ChordQuality,
  ChordVoicing,
  chordName,
  chordProgression,
  progressionChords,
  voiceProgression,
} from "../entities/chordProgressions"
import { sequencerScale } from "../entities/modulation"
import { PaceId } from "../entities/paces"
import { inScale, ScaleJSON } from "../entities/scale"
import {
  MAX_STEPS,
  NOTES_PER_STEP,
  PatchJSON,
  StepIndex,
} from "../entities/types"

import { insertSteps } from "./patchCommands"

/**
 * Writing a chord progression into a patch's steps (#478). Everything here
 * reads and writes only the patch it is given, so the dialog can show or sound
 * a candidate without touching the real one. The import is built from the
 * plan, so what the dialog says and what happens can't disagree.
 */

export interface ChordImportOptions {
  // a CHORD_PROGRESSIONS id
  progression: string
  // 0 to 11
  tonic: number
  fromStep: StepIndex
  // 1 to 4
  notesPerStep: number
  voicing: ChordVoicing
  // 2 to 6
  octave: number
  pace: PaceId
  // turn on voices for the whole chord
  wholeChord: boolean
  // Goes in after this step, the later steps moving along to make room, rather
  // than over the steps from `fromStep`, which it then ignores (#505).
  insertAfter?: StepIndex
}

export interface ChordImportStep {
  step: StepIndex
  name: string
  quality: ChordQuality
  notes: number[]
}

export interface ChordImportPlan {
  steps: ChordImportStep[]
  size: number
  // how many of the written steps already hold notes
  replaces: number
  scale: ScaleJSON | null
  scaleChanges: boolean
  // whether it all goes in: false only for an insert with too little room left
  fits: boolean
}

/**
 * The step a progression starts on by default: the one after the last holding
 * notes within the sequence, so the default can't overwrite anything.
 */
export const firstFreeStep = (patch: PatchJSON): StepIndex => {
  for (let step = patch.size - 1; step >= 0; step--) {
    if (patch.steps[step].notes.length > 0) {
      return step + 1
    }
  }
  return 0
}

/**
 * What an import starts from, for the dialog and WebMCP alike, so a click and
 * a call with nothing chosen leave a patch the same. A sequence with notes
 * keeps its pace and voices, because they retime and rearrange what is there;
 * an empty one gets a bar a chord and its voices on, so chords sound as chords.
 * Only steps within the sequence count: hidden ones play no part.
 */
export const chordImportDefaults = (
  patch: PatchJSON,
  progression: string,
): Omit<ChordImportOptions, "progression"> => {
  const found = chordProgression(progression)
  const length = found === undefined ? 0 : progressionChords(found).length
  const empty = firstFreeStep(patch) === 0
  return {
    tonic: patch.scale?.tonic ?? 0,
    fromStep: Math.min(
      firstFreeStep(patch),
      chordImportStepLimit(patch, length),
    ),
    notesPerStep: Math.min(NOTES_PER_STEP, patch.maxNotesPerStep),
    voicing: "smooth",
    octave: 4,
    pace: empty ? "1bar" : patch.pace,
    wholeChord: empty,
  }
}

/**
 * The highest From step, from 0, for a progression of `length` chords. Past
 * the end of the sequence, growing it to fit would reveal whatever old notes
 * the steps in the gap hide; past MAX_STEPS - length, the progression would be
 * cut, and a progression is never cut.
 */
export const chordImportStepLimit = (
  patch: PatchJSON,
  length: number,
): StepIndex => Math.max(0, Math.min(patch.size, MAX_STEPS - length))

// Empty steps after `after`, with jumps and the loop following what moves, and
// the sequence that much longer. Steps hidden past its end move along too, so
// none comes into view. MAX_STEPS caps the size for a plan that doesn't fit,
// whose insert never happens.
const withRoom = (
  patch: PatchJSON,
  after: StepIndex,
  count: number,
): PatchJSON => ({
  ...insertSteps(patch, after + 1, count),
  size: Math.min(MAX_STEPS, patch.size + count),
})

// The patch's scale if it holds every note written, because replacing it would
// re-fit the notes in other steps. Otherwise the progression's scale, since a
// voice would bend these notes to one that doesn't hold them; none if no listed
// scale can hold them.
const scaleAfter = (
  patch: PatchJSON,
  scaleName: string | null,
  tonic: number,
  notes: readonly number[],
): ScaleJSON | null => {
  const current = patch.scale
  if (current !== null && notes.every((note) => inScale(current, note))) {
    return current
  }
  return scaleName === null
    ? null
    : sequencerScale({ tonic, name: scaleName }, current?.fit ?? "up")
}

/**
 * What an import would do, for the dialog to show before anything changes;
 * null for an unknown progression. A From step past its limit is brought back
 * to it.
 */
export const chordImportPlan = (
  patch: PatchJSON,
  options: ChordImportOptions,
): ChordImportPlan | null => {
  const progression = chordProgression(options.progression)
  if (progression === undefined) {
    return null
  }
  const chords = progressionChords(progression)
  if (options.insertAfter !== undefined) {
    const inner = chordImportPlan(
      withRoom(patch, options.insertAfter, chords.length),
      { ...options, insertAfter: undefined, fromStep: options.insertAfter + 1 },
    )
    return inner && { ...inner, fits: patch.size + chords.length <= MAX_STEPS }
  }
  const voiced = voiceProgression(chords, options)
  const limit = chordImportStepLimit(patch, chords.length)
  const from = Math.min(limit, Math.max(0, Math.round(options.fromStep)))
  const steps = chords.map((chord, index) => ({
    step: from + index,
    name: chordName(options.tonic, chord),
    quality: chord.quality,
    notes: voiced[index],
  }))
  const scale = scaleAfter(
    patch,
    progression.scale,
    options.tonic,
    voiced.flat(),
  )
  return {
    steps,
    size: Math.max(patch.size, from + chords.length),
    replaces: steps.filter(({ step }) => patch.steps[step].notes.length > 0)
      .length,
    scale,
    // scaleAfter hands back the patch's own scale whenever it keeps it, and a
    // replacement always differs: the same scale would have held the notes
    scaleChanges: scale !== patch.scale,
    fits: true,
  }
}

/**
 * The patch with a progression written in; the patch itself for an unknown
 * one. A written step's notes are replaced and it plays, keeping its jump and
 * envelopes, because a chord says nothing about them. The size only grows; a
 * Custom loop ending before the last chord is moved out to it. Sets the pace
 * and Notes per step too: a default patch's 8th would flash chords by.
 */
export const importChordProgression = (
  patch: PatchJSON,
  options: ChordImportOptions,
): PatchJSON => {
  const plan = chordImportPlan(patch, options)
  if (plan === null || !plan.fits) {
    return patch
  }
  if (options.insertAfter !== undefined) {
    return importChordProgression(
      withRoom(patch, options.insertAfter, plan.steps.length),
      { ...options, insertAfter: undefined, fromStep: options.insertAfter + 1 },
    )
  }
  const steps = [...patch.steps]
  for (const { step, notes } of plan.steps) {
    steps[step] = { ...steps[step], notes, state: "normal" }
  }
  const last = plan.steps[plan.steps.length - 1].step
  const notesPerStep = plan.steps[0].notes.length
  return {
    ...patch,
    size: plan.size,
    loop:
      patch.loop.mode === "custom" && patch.loop.end < last
        ? { ...patch.loop, end: last }
        : patch.loop,
    maxNotesPerStep: notesPerStep,
    pace: options.pace,
    scale: plan.scale,
    steps,
    voices: options.wholeChord
      ? patch.voices.map((voice, index) =>
          index < notesPerStep
            ? { ...voice, enabled: true, rule: "nth" as const }
            : voice,
        )
      : patch.voices,
  }
}
