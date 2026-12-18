import { hasContent } from "../engine/loopRange"
import {
  Chord,
  ChordQuality,
  ChordVoicing,
  chordName,
  chordProgression,
  progressionChords,
  voiceProgression,
} from "../entities/chordProgressions"
import { SEQUENCER_SCALES, sequencerScale } from "../entities/modulation"
import { inScale, ScaleJSON } from "../entities/scale"
import {
  MAX_STEPS,
  NOTES_PER_STEP,
  PatchJSON,
  StepIndex,
} from "../entities/types"
import { deleteSteps, insertSteps } from "./patchCommands"

/**
 * Inserting a chord progression into a patch's steps (#478, #505). Everything
 * here reads and writes only the patch it is given, so the dialog can show or
 * sound a candidate without touching the real one. The insert is built from
 * the plan, so what the dialog says and what happens can't disagree.
 *
 * Where it goes follows the selection, whichever way it was opened: after one
 * step, in place of several, or with none named after the last step holding
 * notes. A sequence with nothing on it fills from its start either way. Steps move rather than being
 * written over, so the sequence's length changes by design.
 */

export interface ChordImportOptions {
  // A catalogue id, or the ordered chords from the custom builder.
  progression: string | readonly Chord[]
  // 0 to 11
  tonic: number
  // the steps selected, see the top of this file
  selection: readonly StepIndex[]
  // 1 to 4
  notesPerStep: number
  voicing: ChordVoicing
  // 2 to 6
  octave: number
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
  // how many of the steps taken out held notes
  replaces: number
  scale: ScaleJSON | null
  scaleChanges: boolean
  // false when the result would push notes past what a patch can hold
  fits: boolean
}

export interface ChordPlacement {
  // where the first chord goes
  at: StepIndex
  // the steps it replaces, lowest first; none for an insert
  removed: StepIndex[]
}

/** The step after the last holding notes within the sequence, or 0. */
const firstFreeStep = (patch: PatchJSON): StepIndex => {
  for (let step = patch.size - 1; step >= 0; step--) {
    if (patch.steps[step].notes.length > 0) {
      return step + 1
    }
  }
  return 0
}

export const chordPlacement = (
  patch: PatchJSON,
  selection: readonly StepIndex[],
): ChordPlacement => {
  const steps = [...new Set(selection)].sort((a, b) => a - b)
  // A pattern with nothing on it fills from step 1, whatever is selected: the
  // selected step there is just where the cursor sits, and inserting after it
  // would leave an empty step before the chords.
  if (!patch.steps.slice(0, patch.size).some(hasContent))
    return { at: 0, removed: [] }
  if (steps.length === 0) return { at: firstFreeStep(patch), removed: [] }
  // An empty selected step takes the first chord (#509): going in after it
  // would leave it as a gap between chords, which the grid shows as a rest.
  if (steps.length === 1)
    return {
      at: hasContent(patch.steps[steps[0]]) ? steps[0] + 1 : steps[0],
      removed: [],
    }
  return { at: steps[0], removed: steps }
}

/**
 * What an insert starts from, for the dialog and WebMCP alike, so a click and
 * a call with nothing chosen leave a patch the same.
 */
export const chordImportDefaults = (
  patch: PatchJSON,
): Omit<ChordImportOptions, "progression" | "selection"> => ({
  tonic: patch.scale?.tonic ?? 0,
  notesPerStep: Math.min(NOTES_PER_STEP, patch.maxNotesPerStep),
  voicing: "smooth",
  octave: 4,
})

// The steps an insert actually adds: chords landing on empty steps within the
// sequence fill them in place, so only the rest push later steps along (#509:
// filling empty steps never grows the sequence). A replacement adds them all.
interface Room {
  at: StepIndex
  removed: StepIndex[]
  count: number
}

const roomFor = (
  patch: PatchJSON,
  { at, removed }: ChordPlacement,
  count: number,
): Room => {
  if (removed.length > 0) return { at, removed, count }
  let free = 0
  while (
    free < count &&
    at + free < patch.size &&
    !hasContent(patch.steps[at + free])
  )
    free++
  return { at: at + free, removed, count: count - free }
}

// The selection taken out and empty steps put in, with jumps and the loop
// following what moves. Steps hidden past the end move by as much as the size
// changes, so none comes into view. MAX_STEPS caps the size for a plan that
// doesn't fit, whose insert never happens.
const withRoom = (
  patch: PatchJSON,
  { at, removed, count }: Room,
): PatchJSON => ({
  ...insertSteps(deleteSteps(patch, removed), at, count),
  size: Math.min(MAX_STEPS, patch.size - removed.length + count),
})

// Guard: only steps with something on them count against MAX_STEPS. A new patch
// is already MAX_STEPS long and empty, so counting every step would refuse any
// insert into it, though the empty steps pushed off the end lose nothing.
const stepsNeeded = (
  patch: PatchJSON,
  { at, removed, count }: Room,
): number => {
  let last = patch.size - 1
  while (last >= 0 && !hasContent(patch.steps[last])) last--
  const moved =
    last < at
      ? 0
      : last - removed.filter((step) => step <= last).length + count + 1
  return Math.max(at + count, moved)
}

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
 * What an insert would do, for the dialog to show before anything changes;
 * null for an unknown progression.
 */
export const chordImportPlan = (
  patch: PatchJSON,
  options: ChordImportOptions,
): ChordImportPlan | null => {
  const source = options.progression
  const preset =
    typeof source === "string" ? chordProgression(source) : undefined
  const chords =
    typeof source !== "string" ? source : preset && progressionChords(preset)
  if (!chords?.length || chords.length > MAX_STEPS) return null
  const scaleName = preset
    ? preset.scale
    : (SEQUENCER_SCALES.find(({ steps }) =>
        chords.every((chord) =>
          chord.intervals.every((interval) =>
            steps.includes((chord.root + interval) % 12),
          ),
        ),
      )?.name ?? null)
  const voiced = voiceProgression(chords, options)
  const placement = chordPlacement(patch, options.selection)
  const room = roomFor(patch, placement, chords.length)
  const size = patch.size - room.removed.length + room.count
  const scale = scaleAfter(patch, scaleName, options.tonic, voiced.flat())
  return {
    steps: chords.map((chord, index) => ({
      step: placement.at + index,
      name: chordName(options.tonic, chord),
      quality: chord.quality,
      notes: voiced[index],
    })),
    size: Math.min(MAX_STEPS, size),
    replaces: placement.removed.filter(
      (step) => patch.steps[step].notes.length > 0,
    ).length,
    scale,
    // scaleAfter hands back the patch's own scale whenever it keeps it, and a
    // replacement always differs: the same scale would have held the notes
    scaleChanges: scale !== patch.scale,
    fits: stepsNeeded(patch, room) <= MAX_STEPS,
  }
}

/**
 * The patch with a progression put in; the patch itself for an unknown one or
 * one that doesn't fit. A chord's step plays; one put in or replacing a
 * selection is new, with no jump or envelopes, and an empty one filled keeps
 * its jump. A Custom loop ending before the last chord is moved out to it.
 * Sets Notes per step to match.
 *
 * Guard: the pace and voices stay as they are, even on a new patch, whose 8th
 * pace and single voice play only each chord's lowest note, briefly. Those
 * settings decide how long a chord lasts and which notes sound, by the user's
 * decision on #478; the import options that overrode them were removed.
 */
export const importChordProgression = (
  patch: PatchJSON,
  options: ChordImportOptions,
): PatchJSON => {
  const plan = chordImportPlan(patch, options)
  if (plan === null || !plan.fits) {
    return patch
  }
  const room = withRoom(
    patch,
    roomFor(patch, chordPlacement(patch, options.selection), plan.steps.length),
  )
  const steps = [...room.steps]
  for (const { step, notes } of plan.steps) {
    steps[step] = { ...steps[step], notes, state: "normal" }
  }
  const last = plan.steps[plan.steps.length - 1].step
  return {
    ...room,
    loop:
      room.loop.mode === "custom" && room.loop.end < last
        ? { ...room.loop, end: last }
        : room.loop,
    maxNotesPerStep: plan.steps[0].notes.length,
    scale: plan.scale,
    steps,
  }
}
