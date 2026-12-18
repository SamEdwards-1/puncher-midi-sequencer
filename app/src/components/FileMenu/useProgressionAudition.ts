import {
  ChordImportOptions,
  chordImportPlan,
  importChordProgression,
  paceBeats,
  stepPace,
} from "@midiseq/core"
import { useCallback, useEffect, useRef, useState } from "react"
import { useMobxGetter } from "../../hooks/useMobxSelector"
import { usePatch } from "../../hooks/usePatch"
import { useStores } from "../../hooks/useStores"

/**
 * Hears a progression before it is imported: one chord, or all of them in
 * order. Each is sounded from the patch the import would make, handed to the
 * player alone, so neither the patch nor the undo history changes. Anything
 * sounding stops when an option changes, when the sequence starts, and when
 * the dialog closes, so no note outlives what it was for. A dialog that
 * sounded nothing stops nothing: in the plug-in each stopPreview reaches
 * native, and would cut a step audition still ringing from before (#484).
 */
export const useProgressionAudition = (options: ChordImportOptions) => {
  const { player } = useStores()
  const patch = usePatch()
  const isPlaying = useMobxGetter(player, "isPlaying")
  const [sounding, setSounding] = useState<number | null>(null)
  const [running, setRunning] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const sounded = useRef(false)

  const stop = useCallback(() => {
    clearTimeout(timer.current)
    player.stopPreview()
    setSounding(null)
    setRunning(false)
  }, [player])

  const sound = (index: number, onward: boolean) => {
    clearTimeout(timer.current)
    const steps = chordImportPlan(patch, options)?.steps
    const chord = steps?.[index]
    if (steps === undefined || chord === undefined) {
      stop()
      return
    }
    const candidate = importChordProgression(patch, options)
    sounded.current = true
    player.previewStep(chord.step, candidate)
    setSounding(index)
    setRunning(onward)
    const length =
      (paceBeats(stepPace(candidate, chord.step)) * 60000) / candidate.tempo
    timer.current = setTimeout(() => {
      if (onward && index + 1 < steps.length) sound(index + 1, true)
      else stop()
    }, length)
  }

  // the options as one value: a fresh object each render says nothing
  const chosen = JSON.stringify(options)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `chosen` and `isPlaying` are what it runs for
  useEffect(() => {
    if (timer.current !== undefined) stop()
    timer.current = undefined
  }, [chosen, isPlaying, stop])

  // Import, Cancel and Escape all end here, and a chord still on its way
  // from the player must not arrive after the dialog has gone.
  useEffect(
    () => () => {
      clearTimeout(timer.current)
      if (sounded.current) player.stopPreview()
    },
    [player],
  )

  return {
    sounding,
    running,
    // previewStep has no effect while the sequence plays
    disabled: isPlaying,
    soundChord: (index: number) => sound(index, false),
    play: () => sound(0, true),
    stop,
  }
}
