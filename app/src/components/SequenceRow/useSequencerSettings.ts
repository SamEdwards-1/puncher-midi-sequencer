import { Direction, LoopMode, SequencerSetting } from "@midiseq/core"
import { comparer } from "mobx"
import { useEffect, useMemo } from "react"
import { usePatchEditor } from "../../actions/patch"
import { usePatchSelector } from "../../hooks/usePatch"
import { useStores } from "../../hooks/useStores"
import {
  guessScales,
  makeScale,
  SEQUENCER_SCALE_CHOICES,
  scaleFit,
  weightsOfNotes,
} from "../../theory/scales"
import { DetectedScale } from "../Scale/ScalePicker"

export const DIRECTIONS: Direction[] = [
  "fwd",
  "bwd",
  "fwdbwd",
  "bwdfwd",
  "random",
  "random+",
]

export const LOOP_MODES: LoopMode[] = ["recorded", "all", "custom"]

// a setting of the sequencer's that a CC can drive
export const sequencerTarget = (setting: SequencerSetting) =>
  ({ kind: "sequencer", setting }) as const

/**
 * The sequencer's settings, as the sequence row and a phone's summary and
 * sheet show them: the settings themselves, which edits to the steps and
 * voices leave be; and the scales found
 * in every note the steps hold, among those the sequencer offers, best
 * first, with how well each fits them. `detect` takes the best in one
 * click. Only a fresh session defaults to the best scale found.
 */
export const useSequencerSettings = () => {
  const settings = usePatchSelector(
    (patch) => ({
      size: patch.size,
      pace: patch.pace,
      direction: patch.direction,
      loop: patch.loop,
      syncVoices: patch.syncVoices,
      maxNotesPerStep: patch.maxNotesPerStep,
      scale: patch.scale,
      transposeAmt: patch.transposeAmt,
      transposeFit: patch.transposeFit,
    }),
    [],
    comparer.shallow,
  )
  // every step's notes, which an edit to anything else on a step keeps
  const notes = usePatchSelector(
    (patch) => patch.steps.map((step) => step.notes),
    [],
    comparer.shallow,
  )
  const { editScale } = usePatchEditor()
  // found from every note the steps hold, among the scales offered here
  const { guesses, detected } = useMemo(() => {
    const weights = weightsOfNotes(notes.flat())
    const guesses = guessScales(weights, SEQUENCER_SCALE_CHOICES)
    return {
      guesses,
      detected: guesses.map(
        (guess): DetectedScale => ({ ...guess, fit: scaleFit(guess, weights) }),
      ),
    }
  }, [notes])
  // the scale that best fits the notes, taken in one click
  const best = guesses[0]
  const detect = () => {
    const next =
      best && makeScale(best.tonic, best.name, settings.scale?.fit ?? "up")
    if (next) {
      editScale(next)
    }
  }
  const { sequencerStore } = useStores()
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once, on mount
  useEffect(() => {
    if (sequencerStore.initialScaleHandled) {
      return
    }
    sequencerStore.initialScaleHandled = true
    if (settings.scale === null && best) {
      detect()
    }
  }, [])
  return {
    settings,
    guesses,
    detected,
    best,
    detect,
  }
}

/** What useSequencerSettings gives, for a part that shows what its owner reads. */
export type SequencerSettings = ReturnType<typeof useSequencerSettings>
