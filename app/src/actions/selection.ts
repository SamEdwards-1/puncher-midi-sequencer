import { clipSteps, StepState } from "@midiseq/core"
import { useMemo } from "react"
import { useSelectionAccess } from "../hooks/useSequencerView"
import { useStores } from "../hooks/useStores"
import { usePatchEditor } from "./patch"

const run = (first: number, count: number) =>
  Array.from({ length: count }, (_, offset) => first + offset)

/**
 * What the steps selected can be told to do: the grid's menu, the step
 * editor's buttons and the keyboard all act on the selection as it is when
 * they are used, one step or a group. A group pastes in as a run, the steps
 * from there on moving along to make room; one step lands over the step it
 * is pasted onto.
 */
export function useSelectionActions() {
  const { sequencerStore } = useStores()
  const { selectedSteps, selectGroup, selectStep, copiedSteps, copySteps } =
    useSelectionAccess()
  const { pasteSteps, clearSteps, insertStep, removeSteps, editStepStates } =
    usePatchEditor()

  return useMemo(() => {
    const selected = () => selectedSteps(sequencerStore.patch.size)
    return {
      copy: () => {
        copySteps(clipSteps(sequencerStore.patch, selected()))
      },
      // the run pasted is then the selection, to show where it went
      paste: () => {
        const copied = copiedSteps()
        if (copied === null) {
          return
        }
        const [first] = selected()
        const room = sequencerStore.patch.steps.length - first
        pasteSteps(first, copied)
        if (copied.steps.length > 1) {
          selectGroup(run(first, Math.min(copied.steps.length, room)))
        }
      },
      clear: () => clearSteps(selected()),
      setState: (state: StepState) => editStepStates(selected(), state),
      // as many empty steps as are selected, which are then selected
      insertBefore: () => {
        const steps = selected()
        insertStep(steps[0], steps.length)
        selectGroup(run(steps[0], steps.length))
      },
      insertAfter: () => {
        const steps = selected()
        const at = steps[steps.length - 1] + 1
        insertStep(at, steps.length)
        selectGroup(run(at, steps.length))
      },
      // Delete: when the sequence got shorter, the selection is the step now
      // where the first one removed was, or the last if that is gone.
      remove: () => {
        const steps = selected()
        const before = sequencerStore.patch.size
        removeSteps(steps)
        const { size } = sequencerStore.patch
        if (size < before) {
          selectStep(Math.min(steps[0], size - 1))
        }
      },
    }
  }, [
    sequencerStore,
    selectedSteps,
    selectGroup,
    selectStep,
    copiedSteps,
    copySteps,
    pasteSteps,
    clearSteps,
    insertStep,
    removeSteps,
    editStepStates,
  ])
}
