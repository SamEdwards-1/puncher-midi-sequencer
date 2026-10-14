import {
  EnvelopeValues,
  PatternStepJSON,
  StepClip,
  StepJSON,
  StepState,
  stepCount,
  VoiceDot,
  VoiceIndex,
} from "@midiseq/core"
import { atom, useAtom, useAtomValue, useSetAtom, useStore } from "jotai"
import { atomWithStorage } from "jotai/utils"
import { useCallback, useMemo } from "react"
import type { View } from "../components/StepEditor/envelopeGeometry"

// View state, kept out of the patch so it is never saved or undone.
const selectedVoiceAtom = atom<VoiceIndex>(0)
// The step the editor shows, which a click sets. More steps can be selected
// with it — a run shift-clicked, a block dragged around — and a click that
// sets the step sets them again, to it alone.
const anchorStepAtom = atom(0)
const stepGroupAtom = atom<readonly number[] | null>(null)
// The step sounding while the sequence plays, which the editor follows in
// the selection's place; null when stopped. It is the playhead's, not the
// selection: Stop clears it and the step selected is shown again, as it was
// before Play or as it was clicked while playing.
const followedStepAtom = atom<number | null>(null)
const selectedStepAtom = atom(
  (get) => get(followedStepAtom) ?? get(anchorStepAtom),
  (_get, set, step: number) => {
    set(followedStepAtom, null)
    set(anchorStepAtom, step)
    set(stepGroupAtom, null)
  },
)
// in order, always holding at least the step shown
const selectedStepsAtom = atom((get) => {
  const followed = get(followedStepAtom)
  return followed !== null
    ? [followed]
    : (get(stepGroupAtom) ?? [get(anchorStepAtom)])
})
// the steps from the one shown to another, it staying the step shown
const selectThroughAtom = atom(null, (get, set, to: number) => {
  const from = get(selectedStepAtom)
  const first = Math.min(from, to)
  set(followedStepAtom, null)
  set(anchorStepAtom, from)
  set(
    stepGroupAtom,
    Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => first + i),
  )
})
// these steps, the first of them the one shown
const selectGroupAtom = atom(null, (_get, set, steps: readonly number[]) => {
  const sorted = [...new Set(steps)].sort((a, b) => a - b)
  set(followedStepAtom, null)
  set(anchorStepAtom, sorted[0] ?? 0)
  set(stepGroupAtom, sorted.length > 1 ? sorted : null)
})
// back to the one step selected, the group around it let go; a step the
// editor is following stays shown, and is not made the one selected
const collapseSelectionAtom = atom(null, (_get, set) =>
  set(stepGroupAtom, null),
)
// an in-app clipboard, so copying steps needs no clipboard permission
const copiedStepsAtom = atom<StepClip | null>(null)
const copiedDotAtom = atom<PatternStepJSON | null>(null)

export function useCopiedDot() {
  return useAtom(copiedDotAtom)
}

// a CC lane's values, which paste into any CC on any step
const copiedEnvelopeAtom = atom<EnvelopeValues | null>(null)

export function useCopiedEnvelope() {
  return useAtom(copiedEnvelopeAtom)
}

// Counts imports, so the grid can greet each with its steps bouncing in.
const gridLandingAtom = atom(0)

export function useGridLanding() {
  return useAtomValue(gridLandingAtom)
}

export function useLandGrid() {
  const set = useSetAtom(gridLandingAtom)
  return () => set((count) => count + 1)
}

/**
 * The last edit made to steps in place — cleared, pasted onto, or steps
 * inserted or deleted there — so the grid can move its steps to show it.
 * `id` counts the edits, so the same one twice over is still news. `step` is
 * the first step it touched. `count` is how many an insert brought in, one
 * unless a run was pasted, and `steps` which a clear emptied. An insert that
 * pushes a step with notes off the grid's end says what state that step was
 * in, so the grid can show it falling away.
 */
export type GridEditKind = "clear" | "paste" | "insert" | "delete"
export interface GridEdit {
  kind: GridEditKind
  step: number
  id: number
  count: number
  steps?: readonly number[]
  pushedOff?: StepState
}
const gridEditAtom = atom<GridEdit | null>(null)

export function useGridEdit() {
  return useAtomValue(gridEditAtom)
}

export function useShowGridEdit() {
  const set = useSetAtom(gridEditAtom)
  return useCallback(
    (
      kind: GridEditKind,
      step: number,
      more: {
        count?: number
        steps?: readonly number[]
        pushedOff?: StepState
      } = {},
    ) =>
      set((last) => ({
        kind,
        step,
        id: (last?.id ?? 0) + 1,
        count: more.count ?? 1,
        steps: more.steps,
        pushedOff: more.pushedOff,
      })),
    [set],
  )
}

/**
 * What a click on the grid does. Normally it selects a step; a mode makes it
 * set a jump target instead.
 */
export type GridMode = "dest" | "normal"
const gridModeAtom = atom<GridMode | null>(null)

export function useGridMode() {
  return useAtom(gridModeAtom)
}

// Whether clicking a step sounds it. Remembered between visits.
const previewOnClickAtom = atomWithStorage("midiseq.previewOnClick", true)

export function usePreviewOnClick() {
  return useAtom(previewOnClickAtom)
}

// Whether the step editor's notes and jump show under its header, or the
// header alone. Remembered between visits.
const stepEditorOpenAtom = atomWithStorage("midiseq.stepEditorOpen", true)

// On a phone, where the step has a tab of its own over the lanes and the
// roll, it starts folded to its header, whatever it is elsewhere.
const phoneStepEditorOpenAtom = atom(false)

export function useStepEditorOpen(phone = false) {
  const desktop = useAtom(stepEditorOpenAtom)
  const onPhone = useAtom(phoneStepEditorOpenAtom)
  return phone ? onPhone : desktop
}

// The envelope editor's tool, grid and open lane. The grid is a note value
// in beats; the lane is a voice's velocity or a CC envelope, by its id.
export type EnvelopeTool = "edit" | "draw" | "erase"
// A CC lane is its number and channel rather than one step's envelope, so
// the tab stays open from step to step.
export type EnvelopeLane =
  | { kind: "velocity"; voice: VoiceIndex }
  | { kind: "cc"; cc: number; channel: number }
const envelopeToolAtom = atom<EnvelopeTool>("edit")
const envelopeGridAtom = atom(0.25)
const selectedLaneAtom = atom<EnvelopeLane | null>(null)

export function useEnvelopeTool() {
  return useAtom(envelopeToolAtom)
}

export function useEnvelopeGrid() {
  return useAtom(envelopeGridAtom)
}

export function useSelectedLane() {
  return useAtom(selectedLaneAtom)
}

// The stretch of the step the piano roll is zoomed in on, from 0 to 1, as
// its ruler sets it; kept from step to step, as they all share one pace.
// The voice lanes laid out against the roll follow it, and the roll's width
// in pixels (its plot, between the keys and the axis), which picks how
// closely its columns are shaded and ruled.
const rollViewAtom = atom<View>({ start: 0, end: 1 })
const rollWidthAtom = atom(0)

export function useRollView() {
  return useAtom(rollViewAtom)
}

export function useRollWidth() {
  return useAtom(rollWidthAtom)
}

// The pattern dot that played the note pointed at in the envelope editor's
// piano roll, for the lanes to mark, and where in the step the note
// starts, from 0 to 1, for the pace the dot then played at; null while none
// is pointed at, and while the sequence runs.
export type PointedNote = VoiceDot & { start: number }
const pointedNoteDotAtom = atom<PointedNote | null>(null)

export function usePointedNoteDot() {
  return useAtomValue(pointedNoteDotAtom)
}

export function useSetPointedNoteDot() {
  return useSetAtom(pointedNoteDotAtom)
}

// The pattern dot under the mouse in the lanes: its collisions bob
// wherever they are marked, and its notes come up out of the piano roll's
// dimmed ones.
const hoveredDotAtom = atom<VoiceDot | null>(null)

export function useHoveredDot() {
  return useAtom(hoveredDotAtom)
}

// The pattern dot selected in the lanes, its options open: the piano roll
// rings its notes and names it. Null while none is.
const selectedDotAtom = atom<VoiceDot | null>(null)

export function useSelectedDot() {
  return useAtomValue(selectedDotAtom)
}

export function useSetSelectedDot() {
  return useSetAtom(selectedDotAtom)
}

// The voice open on a phone, its dots two rows of eight. A tap on a dot
// opens its voice, but a stroke painted across dots selects one without
// opening anything, so the two are kept apart. Null while every voice is a
// pip row.
const phoneOpenVoiceAtom = atom<VoiceIndex | null>(0)

export function usePhoneOpenVoice() {
  return useAtom(phoneOpenVoiceAtom)
}

// A note tapped in the piano roll, whose dot flashes in the lanes; `id`
// counts the taps, so the same note twice flashes twice.
export interface FlashedDot extends VoiceDot {
  id: number
}
const flashedDotAtom = atom<FlashedDot | null>(null)

export function useFlashedDot() {
  return useAtomValue(flashedDotAtom)
}

export function useFlashDot() {
  const set = useSetAtom(flashedDotAtom)
  return useCallback(
    (dot: VoiceDot) => set((last) => ({ ...dot, id: (last?.id ?? 0) + 1 })),
    [set],
  )
}

// Asks for the envelope editor to be brought into view: set when a lane is
// opened from elsewhere — a setting's modulation — and cleared once the
// editor has been shown, which may wait for its pane to be chosen.
const revealEnvelopeAtom = atom(false)

export function useRevealEnvelope() {
  return useAtom(revealEnvelopeAtom)
}

// A phone's tab open: the grid's, the one shown first, the step's (its
// lanes and its roll).
export type SidePane = "grid" | "step"
const sidePaneAtom = atom<SidePane>("grid")

export function useSidePane() {
  return useAtom(sidePaneAtom)
}

/**
 * Which voices were on before a solo, and the voice soloed, so un-soloing
 * it can bring them back. Soloing is only ever the voices' own Enable
 * settings; this remembers what they were.
 */
export interface SoloRestore {
  voice: VoiceIndex
  enabled: readonly boolean[]
}
const soloRestoreAtom = atom<SoloRestore | null>(null)

export function useSoloRestore() {
  return useAtom(soloRestoreAtom)
}

// Whether a voice's instrument, changed, changes every voice's with it, and
// while it does, each voice's instrument from before they were linked, which
// unlinking gives back. Unlinked to start with, every visit.
const linkedInstrumentsAtom = atom<readonly number[] | null>(null)

export function useLinkedInstruments() {
  return useAtom(linkedInstrumentsAtom)
}

// The voice whose Presets panel hangs under its open card, if any.
const presetsPanelAtom = atom<VoiceIndex | null>(null)

export function usePresetsPanel() {
  return useAtom(presetsPanelAtom)
}

/**
 * Dots selected together in an open voice (#310): shift-clicked through from
 * the dot whose options are open, dragged round with the mouse, or drawn
 * across with a finger after a long press. While there are some, a preset
 * chosen in the voice's Presets, or an edit there, changes those dots alone
 * (applyRhythmPreset, transformPattern); the dot whose options are open
 * stays the one it was. Sorted, one or more (a box can hold a single dot,
 * a Shift range two or more); null while there is none.
 */
export interface DotSelection {
  voice: VoiceIndex
  dots: readonly number[]
}
const dotSelectionAtom = atom<DotSelection | null>(null)

export function useDotSelection() {
  return useAtom(dotSelectionAtom)
}

/**
 * A voice's selected dots, or undefined for it to act on all of them: what
 * its Presets panel hands a preset or an edit.
 */
export function useSelectedDotsOf(voice: VoiceIndex) {
  const selection = useAtomValue(dotSelectionAtom)
  return selection?.voice === voice ? selection.dots : undefined
}

/**
 * A rhythm preset shown on a voice's dots before it is chosen; with `dots`,
 * on those alone, as choosing it with them selected would put it.
 */
export interface PresetPreview {
  voice: VoiceIndex
  id: string
  dots?: readonly number[]
}

// The preset being looked at in the Presets list, if any: the voice's card
// draws it, dashed, in place of its dots, which stay as they are.
const presetPreviewAtom = atom<PresetPreview | null>(null)

export function usePresetPreview() {
  return useAtom(presetPreviewAtom)
}

export function useSelectedVoice() {
  return useAtom(selectedVoiceAtom)
}

export function useSelectedStep() {
  return useAtom(selectedStepAtom)
}

export function useSetSelectedStep() {
  return useSetAtom(selectedStepAtom)
}

// Sets the step the editor follows as the sequence plays, null once stopped.
export function useSetFollowedStep() {
  return useSetAtom(followedStepAtom)
}

/**
 * The steps selected, in order: the one shown, and any shift-clicked or
 * dragged around with it. The grid's size is what they are within, so steps
 * a smaller size has hidden are not among them.
 */
export function useStepSelection(size: number) {
  const steps = useAtomValue(selectedStepsAtom)
  const anchor = useAtomValue(selectedStepAtom)
  return useMemo(() => withinGrid(steps, anchor, size), [steps, anchor, size])
}

const withinGrid = (steps: readonly number[], anchor: number, size: number) => {
  const shown = steps.filter((step) => step < stepCount(size))
  return shown.length > 0 ? shown : [anchor]
}

export function useSelectThrough() {
  return useSetAtom(selectThroughAtom)
}

export function useSelectGroup() {
  return useSetAtom(selectGroupAtom)
}

export function useCollapseSelection() {
  return useSetAtom(collapseSelectionAtom)
}

// What copy and paste work with: one step, or a run of them.
export function useCopiedSteps() {
  return useAtom(copiedStepsAtom)
}

/**
 * The selection, for what acts as a person would from outside React's
 * rendering — an agent's tools. Each is read or set when called, so holding
 * them re-renders nothing.
 */
export function useSelectionAccess() {
  const store = useStore()
  return useMemo(
    () => ({
      selectedStep: () => store.get(selectedStepAtom),
      selectStep: (step: number) => store.set(selectedStepAtom, step),
      selectedVoice: () => store.get(selectedVoiceAtom),
      // as a click on its lane's name does: its card opens, its settings
      // in it, on its first dot unless it is open already
      selectVoice: (voice: VoiceIndex) => {
        store.set(selectedVoiceAtom, voice)
        if (store.get(selectedDotAtom)?.voice !== voice) {
          store.set(selectedDotAtom, { voice, dot: 0 })
        }
      },
      // whether a click on a step sounds it
      auditions: () => store.get(previewOnClickAtom),
      // the steps selected, within the grid's size
      selectedSteps: (size: number) =>
        withinGrid(
          store.get(selectedStepsAtom),
          store.get(selectedStepAtom),
          size,
        ),
      selectGroup: (steps: readonly number[]) =>
        store.set(selectGroupAtom, steps),
      // the steps copied, which the grid's menu and the step editor paste
      copiedSteps: () => store.get(copiedStepsAtom),
      copySteps: (clip: StepClip) => store.set(copiedStepsAtom, clip),
      // the first of them, for what handles one step
      copiedStep: () => store.get(copiedStepsAtom)?.steps[0] ?? null,
      copyStep: (step: StepJSON) =>
        store.set(copiedStepsAtom, {
          steps: [step],
          within: [{ dest: null, normal: null }],
        }),
    }),
    [store],
  )
}
