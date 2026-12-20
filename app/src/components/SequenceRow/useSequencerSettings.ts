import {
  Direction,
  LoopMode,
  movedScale,
  SequencerSetting,
} from "@midiseq/core"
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
import { useShownModulation } from "../Modulation/ModulatedField"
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

// The app's stores whose patch has had its first look for a scale. Once an
// app, not once a mount: the row goes and comes back with the grid's tab,
// and a scale taken away there is to stay away.
const defaulted = new WeakSet<object>()

// a setting of the sequencer's that a CC can drive
export const sequencerTarget = (setting: SequencerSetting) =>
  ({ kind: "sequencer", setting }) as const

/**
 * The sequencer's settings, as the sequence row and a phone's Setup tab show
 * them: the settings themselves, which edits to the steps and voices leave
 * be; the scale as a step moves it, for its selects; and the scales found
 * in every note the steps hold, among those the sequencer offers, best
 * first, with how well each fits them. `detect` takes the best in one
 * click. On first load, a patch with no scale takes the best of those
 * found.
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
  // The scale's tonic and its name are each a setting of their own, with a
  // gear on its select; the selects show the scale a step moves them to.
  const tonicShown = useShownModulation(sequencerTarget("tonic"))
  const nameShown = useShownModulation(sequencerTarget("scale"))
  const shownScale =
    tonicShown.showing === undefined && nameShown.showing === undefined
      ? settings.scale
      : movedScale(
          settings.scale,
          (tonicShown.showing?.value as number | undefined) ??
            settings.scale?.tonic,
          nameShown.showing === undefined
            ? settings.scale?.name
            : (nameShown.showing.value as string | null),
        )
  // every step's notes, which an edit to anything else on a step keeps
  const notes = usePatchSelector(
    (patch) => patch.steps.map((step) => step.notes),
    [],
    comparer.shallow,
  )
  const { editScale } = usePatchEditor()
  const stores = useStores()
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
  // on first load, a patch with no scale takes the best of those found
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once, on the app's first mount
  useEffect(() => {
    if (defaulted.has(stores)) {
      return
    }
    defaulted.add(stores)
    if (settings.scale === null && best) {
      detect()
    }
  }, [])
  return {
    settings,
    shownScale,
    tonicShown,
    nameShown,
    guesses,
    detected,
    best,
    detect,
  }
}
