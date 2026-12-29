import {
  addEnvelope,
  addStepNote,
  applyRhythmPreset,
  ChordImportOptions,
  clearStep,
  deleteCustomPreset,
  EnvelopeJSON,
  EnvelopeValues,
  editPattern,
  freeVoiceChannel,
  importChordProgression,
  insertSteps,
  JumpJSON,
  MidiImportOptions,
  ModulationJSON,
  ModulationTarget,
  PatchJSON,
  PatternEdit,
  PatternStepJSON,
  PatternTransform,
  pasteEnvelopeValues,
  pasteStep,
  pasteStepClip,
  pasteSteps,
  removeEnvelope,
  removeModulation,
  removeStepNote,
  removeSteps,
  ScaleJSON,
  Signature,
  StepClip,
  StepJSON,
  StepState,
  saveCustomPreset,
  setEuclidean,
  setJump,
  setModulation,
  setPatternStep,
  setPatterns,
  setScale,
  setSequencer,
  setSignature,
  setStepNote,
  setStepNotes,
  setStepState,
  setVoice,
  stepCount,
  togglePatternStep,
  transformPattern,
  transposeStep,
  trimStepsToLimit,
  updateEnvelope,
  VoiceJSON,
  VoicePattern,
} from "@midiseq/core"
import { useCallback } from "react"
import { useLandGrid, useShowGridEdit } from "../hooks/useSequencerView"
import { useStores } from "../hooks/useStores"
import { track, trackModulations } from "../services/analytics"
import { MidiImportSession } from "../services/MidiImportSession"

/**
 * Every edit records the patch for undo first, then replaces it. A key marks
 * a continuous gesture (a drag, or a held stepper) so it lands as one entry.
 */
export function usePatchEditor() {
  const { sequencerStore, history, recorder } = useStores()
  const landGrid = useLandGrid()
  const showGridEdit = useShowGridEdit()

  const apply = useCallback(
    (next: PatchJSON, key?: string) => {
      history.push(key)
      sequencerStore.patch = next
    },
    [sequencerStore, history],
  )

  return {
    editSequencer: useCallback(
      (changes: Partial<PatchJSON>, key?: string) =>
        apply(setSequencer(sequencerStore.patch, changes), key),
      [apply, sequencerStore],
    ),
    // the scale the patch is in; the notes the steps hold are let be
    editScale: useCallback(
      (scale: ScaleJSON | null) => apply(setScale(sequencerStore.patch, scale)),
      [apply, sequencerStore],
    ),
    replacePatterns: useCallback(
      (voices: VoicePattern[]) =>
        apply(setPatterns(sequencerStore.patch, voices)),
      [apply, sequencerStore],
    ),
    // A MIDI file into the steps, as one undoable edit, and the grid's
    // steps bounce in to show it has landed. A take ends first, so the
    // import isn't recorded over.
    importMidi: useCallback(
      async (session: MidiImportSession, options: MidiImportOptions) => {
        recorder.setRecording(false)
        const source = sequencerStore.patch
        const revision = sequencerStore.revision
        const next = await session.apply(source, options)
        if (session.disposed || sequencerStore.revision !== revision)
          return false
        apply(next)
        landGrid()
        track("midi_import")
        return true
      },
      [apply, recorder, sequencerStore, landGrid],
    ),
    // A chord progression into the steps, as one undoable edit, landing as a
    // MIDI file does.
    importChordProgression: useCallback(
      (options: ChordImportOptions) => {
        recorder.setRecording(false)
        apply(importChordProgression(sequencerStore.patch, options))
        landGrid()
        track("chord_progression_import", {
          progression:
            typeof options.progression === "string"
              ? options.progression
              : "custom",
        })
      },
      [apply, recorder, sequencerStore, landGrid],
    ),
    editVoice: useCallback(
      (index: number, changes: Partial<VoiceJSON>, key?: string) => {
        const patch = sequencerStore.patch
        // a channel another voice has moves on to the next free one
        const channel =
          changes.channel === undefined
            ? {}
            : { channel: freeVoiceChannel(patch, index, changes.channel) }
        apply(setVoice(patch, index, { ...changes, ...channel }), key)
      },
      [apply, sequencerStore],
    ),
    // every voice's instrument at once, as one undoable edit
    editVoicesProgram: useCallback(
      (program: number) =>
        apply(
          sequencerStore.patch.voices.reduce(
            (patch, _, index) => setVoice(patch, index, { program }),
            sequencerStore.patch,
          ),
        ),
      [apply, sequencerStore],
    ),
    // each voice's own instrument back at once, as one undoable edit
    editVoicesPrograms: useCallback(
      (programs: readonly number[]) =>
        apply(
          programs.reduce(
            (patch, program, index) => setVoice(patch, index, { program }),
            sequencerStore.patch,
          ),
        ),
      [apply, sequencerStore],
    ),
    // every voice's Enable at once, as one undoable edit
    editVoicesEnabled: useCallback(
      (enabled: readonly boolean[]) =>
        apply(
          enabled.reduce(
            (patch, on, index) => setVoice(patch, index, { enabled: on }),
            sequencerStore.patch,
          ),
        ),
      [apply, sequencerStore],
    ),
    editPatternStep: useCallback(
      (
        voiceIndex: number,
        dotIndex: number,
        changes: Partial<PatternStepJSON>,
        key?: string,
      ) =>
        apply(
          setPatternStep(sequencerStore.patch, voiceIndex, dotIndex, changes),
          key,
        ),
      [apply, sequencerStore],
    ),
    // Several of a voice's dots at once (the dots selected together, #310),
    // as one undoable edit: `changes` to each, or worked out from each dot
    // as it is. A key makes a held stepper's run one edit, as for one dot.
    editPatternSteps: useCallback(
      (
        voiceIndex: number,
        dotIndexes: readonly number[],
        changes:
          | Partial<PatternStepJSON>
          | ((dot: PatternStepJSON) => Partial<PatternStepJSON>),
        key?: string,
      ) =>
        apply(
          dotIndexes.reduce(
            (patch, dotIndex) =>
              setPatternStep(
                patch,
                voiceIndex,
                dotIndex,
                typeof changes === "function"
                  ? changes(patch.voices[voiceIndex].pattern[dotIndex])
                  : changes,
              ),
            sequencerStore.patch,
          ),
          key,
        ),
      [apply, sequencerStore],
    ),
    togglePatternDot: useCallback(
      (voiceIndex: number, dotIndex: number) =>
        apply(togglePatternStep(sequencerStore.patch, voiceIndex, dotIndex)),
      [apply, sequencerStore],
    ),
    rearrangePattern: useCallback(
      (voiceIndex: number, dotIndex: number, action: PatternEdit) => {
        const patch = sequencerStore.patch
        const next = editPattern(patch, voiceIndex, dotIndex, action)
        if (next !== patch) apply(next)
      },
      [apply, sequencerStore],
    ),
    // a named rhythm on a voice: its dots, their number and its pace; or,
    // given the dots selected, on those alone (applyRhythmPreset)
    applyRhythmPreset: useCallback(
      (voiceIndex: number, id: string, dots?: readonly number[]) => {
        const patch = sequencerStore.patch
        const next = applyRhythmPreset(patch, voiceIndex, id, dots)
        if (next !== patch) apply(next)
      },
      [apply, sequencerStore],
    ),
    // a voice's rhythm saved as a custom preset of the patch's, and one
    // deleted, each one undo (customPresets.ts)
    saveCustomPreset: useCallback(
      (voiceIndex: number, name: string) => {
        const patch = sequencerStore.patch
        const next = saveCustomPreset(patch, voiceIndex, name)
        if (next !== patch) apply(next)
      },
      [apply, sequencerStore],
    ),
    // the time signature from a bar on (#457), or with null the change at a
    // bar removed; `from` moves a change to `bar`, as one undo
    setSignature: useCallback(
      (bar: number, signature: Signature | null, from?: number) => {
        const patch = sequencerStore.patch
        const moved =
          from === undefined || from === bar
            ? patch
            : setSignature(patch, from, null)
        const next = setSignature(moved, bar, signature)
        if (next !== patch) apply(next)
      },
      [apply, sequencerStore],
    ),
    deleteCustomPreset: useCallback(
      (id: string) => {
        const patch = sequencerStore.patch
        const next = deleteCustomPreset(patch, id)
        if (next !== patch) apply(next)
      },
      [apply, sequencerStore],
    ),
    // a voice's dots redrawn as E(hits, length, rotate); a key makes a held
    // stepper's run one edit
    setEuclidean: useCallback(
      (
        voiceIndex: number,
        hits: number,
        length: number,
        rotate: number,
        key?: string,
      ) =>
        apply(
          setEuclidean(sequencerStore.patch, voiceIndex, hits, length, rotate),
          key,
        ),
      [apply, sequencerStore],
    ),
    // an edit of a voice's played dots, or of the dots selected
    transformPattern: useCallback(
      (voiceIndex: number, kind: PatternTransform, dots?: readonly number[]) =>
        apply(
          transformPattern(
            sequencerStore.patch,
            voiceIndex,
            kind,
            Math.random,
            dots,
          ),
        ),
      [apply, sequencerStore],
    ),
    editStepState: useCallback(
      (step: number, state: StepState) =>
        apply(setStepState(sequencerStore.patch, step, state)),
      [apply, sequencerStore],
    ),
    editJump: useCallback(
      (step: number, changes: Partial<JumpJSON>) =>
        apply(setJump(sequencerStore.patch, step, changes)),
      [apply, sequencerStore],
    ),
    addNote: useCallback(
      (step: number, note: number) =>
        apply(addStepNote(sequencerStore.patch, step, note)),
      [apply, sequencerStore],
    ),
    replaceStepNotes: useCallback(
      (index: number, notes: number[]) =>
        apply(setStepNotes(sequencerStore.patch, index, notes)),
      [apply, sequencerStore],
    ),
    editNote: useCallback(
      (step: number, position: number, note: number) =>
        apply(
          setStepNote(sequencerStore.patch, step, position, note),
          `note-${step}-${position}`,
        ),
      [apply, sequencerStore],
    ),
    removeNote: useCallback(
      (step: number, position: number) =>
        apply(removeStepNote(sequencerStore.patch, step, position)),
      [apply, sequencerStore],
    ),
    transpose: useCallback(
      (step: number, semitones: number) =>
        apply(
          transposeStep(sequencerStore.patch, step, semitones),
          `transpose-${step}`,
        ),
      [apply, sequencerStore],
    ),
    addEnvelope: useCallback(
      (step: number, envelope: Omit<EnvelopeJSON, "id">) =>
        apply(addEnvelope(sequencerStore.patch, step, envelope)),
      [apply, sequencerStore],
    ),
    editEnvelope: useCallback(
      (
        step: number,
        id: number,
        changes: Partial<Omit<EnvelopeJSON, "id" | "points">>,
      ) =>
        apply(
          updateEnvelope(sequencerStore.patch, step, id, changes),
          `envelope-${step}-${id}`,
        ),
      [apply, sequencerStore],
    ),
    // an envelope's points, as stored, in beats
    editEnvelopePoints: useCallback(
      (
        step: number,
        id: number,
        points: EnvelopeJSON["points"],
        key?: string,
      ) =>
        apply(updateEnvelope(sequencerStore.patch, step, id, { points }), key),
      [apply, sequencerStore],
    ),
    removeEnvelope: useCallback(
      (step: number, id: number) =>
        apply(removeEnvelope(sequencerStore.patch, step, id)),
      [apply, sequencerStore],
    ),
    // a CC's values gone from the step, its envelope left to draw into
    clearEnvelope: useCallback(
      (step: number, id: number) =>
        apply(updateEnvelope(sequencerStore.patch, step, id, { points: [] })),
      [apply, sequencerStore],
    ),
    // values copied from any CC, onto this one
    pasteEnvelope: useCallback(
      (step: number, cc: number, channel: number, values: EnvelopeValues) =>
        apply(
          pasteEnvelopeValues(sequencerStore.patch, step, cc, channel, values),
        ),
      [apply, sequencerStore],
    ),
    // Clearing ends a take first, so what was recorded and the clear are
    // two undo entries rather than one that loses both. This and the ones
    // below show on the grid, its steps moving with the edit.
    clearStepContent: useCallback(
      (step: number) => {
        recorder.setRecording(false)
        apply(clearStep(sequencerStore.patch, step))
        showGridEdit("clear", step)
      },
      [apply, recorder, sequencerStore, showGridEdit],
    ),
    // each of the steps, as one undo entry
    clearSteps: useCallback(
      (steps: readonly number[]) => {
        recorder.setRecording(false)
        apply(
          steps.reduce(
            (patch, step) => clearStep(patch, step),
            sequencerStore.patch,
          ),
        )
        showGridEdit("clear", Math.min(...steps), { steps })
      },
      [apply, recorder, sequencerStore, showGridEdit],
    ),
    paste: useCallback(
      (step: number, source: StepJSON) => {
        apply(pasteStep(sequencerStore.patch, step, source))
        showGridEdit("paste", step)
      },
      [apply, sequencerStore, showGridEdit],
    ),
    // each of the steps made `state`, as one undo entry
    editStepStates: useCallback(
      (steps: readonly number[], state: StepState) =>
        apply(
          steps.reduce(
            (patch, step) => setStepState(patch, step, state),
            sequencerStore.patch,
          ),
        ),
      [apply, sequencerStore],
    ),
    // Steps copied, in at `step`, those from there on moving along to make
    // room, as one undo entry. A single step lands over the one there
    // instead, as `paste` has it. Jumps among the steps copied go on among
    // their copies. Moving steps ends a take too, since it is
    // recording into a step by where it is. The grid's last steps go off its
    // end: the last, with notes, is shown falling away.
    pasteSteps: useCallback(
      (step: number, clip: StepClip) => {
        const patch = sequencerStore.patch
        if (clip.steps.length === 1) {
          apply(pasteStepClip(patch, step, clip))
          showGridEdit("paste", step)
          return
        }
        const count = Math.min(clip.steps.length, patch.steps.length - step)
        if (count <= 0) {
          return
        }
        recorder.setRecording(false)
        const last = patch.steps[stepCount(patch.size) - 1]
        apply(pasteSteps(patch, step, clip))
        showGridEdit("insert", step, {
          count,
          pushedOff: last.notes.length > 0 ? last.state : undefined,
        })
      },
      [apply, recorder, sequencerStore, showGridEdit],
    ),
    // `count` empty steps in at `step`, as one undo entry
    insertStep: useCallback(
      (step: number, count = 1) => {
        recorder.setRecording(false)
        const patch = sequencerStore.patch
        const last = patch.steps[stepCount(patch.size) - 1]
        apply(insertSteps(patch, step, count))
        showGridEdit("insert", step, {
          count,
          pushedOff: last.notes.length > 0 ? last.state : undefined,
        })
      },
      [apply, recorder, sequencerStore, showGridEdit],
    ),
    // What Delete does (core `removeSteps`): the run at the end cleared, the
    // others taken out and the sequence shortened, as one undo entry.
    removeSteps: useCallback(
      (steps: readonly number[]) => {
        recorder.setRecording(false)
        const before = sequencerStore.patch.size
        apply(removeSteps(sequencerStore.patch, steps))
        if (sequencerStore.patch.size === before) {
          showGridEdit("clear", Math.min(...steps), { steps })
        } else {
          showGridEdit("delete", Math.min(...steps))
        }
      },
      [apply, recorder, sequencerStore, showGridEdit],
    ),
    trimToLimit: useCallback(
      () => apply(trimStepsToLimit(sequencerStore.patch)),
      [apply, sequencerStore],
    ),
    // a setting's modulation changed, its envelopes going with it
    editModulation: useCallback(
      (modulation: ModulationJSON, key?: string) =>
        apply(setModulation(sequencerStore.patch, modulation), key),
      [apply, sequencerStore],
    ),
    removeModulation: useCallback(
      (target: ModulationTarget) => {
        const before = sequencerStore.patch
        apply(removeModulation(before, target))
        trackModulations(before, sequencerStore.patch, "editor")
      },
      [apply, sequencerStore],
    ),
  }
}

/**
 * An edit made across a drag. The patch as it was goes into history once, at
 * the first change, and every move after replaces the patch directly, so the
 * whole gesture is one undo entry however long it takes — and a drag that
 * changes nothing leaves no entry at all.
 */
export function usePatchGesture() {
  const { sequencerStore, history } = useStores()

  return useCallback(() => {
    let recorded = false
    return (next: PatchJSON) => {
      if (next === sequencerStore.patch) {
        return
      }
      if (!recorded) {
        history.push()
        recorded = true
      }
      sequencerStore.patch = next
    }
  }, [sequencerStore, history])
}
