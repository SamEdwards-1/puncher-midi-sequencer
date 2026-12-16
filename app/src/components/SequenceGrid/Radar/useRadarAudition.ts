import { PatchJSON } from "@midiseq/core"
import { useCallback, useEffect, useRef, useState } from "react"
import { usePatch } from "../../../hooks/usePatch"
import { useStores } from "../../../hooks/useStores"

// Candidate previews start synchronously. Only stop or advance a request
// we still own, even if another editor auditions the very same step.
export function useRadarAudition(
  candidate: PatchJSON | null,
  steps: readonly number[],
) {
  const patch = usePatch()
  const { player, recorder, sequencerStore } = useStores()
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const owned = useRef<number | undefined>(undefined)
  const [playing, setPlaying] = useState(false)
  const stop = useCallback(() => {
    clearTimeout(timer.current)
    if (
      owned.current !== undefined &&
      player.preview?.request === owned.current &&
      !player.isPlaying
    )
      player.stopPreview()
    owned.current = undefined
    setPlaying(false)
  }, [player])
  // biome-ignore lint/correctness/useExhaustiveDependencies: A changed patch, candidate or selection invalidates the audition.
  useEffect(() => stop, [patch, candidate, steps, stop])
  const play = (from = 0) => {
    if (
      !candidate ||
      player.isPlaying ||
      recorder.isRecording ||
      sequencerStore.patch !== patch
    )
      return
    clearTimeout(timer.current)
    const sound = (position: number) => {
      player.previewStep(steps[position], candidate)
      const current = player.preview
      owned.current = current?.request
      setPlaying(!!current)
      if (!current) return
      const advance = () => {
        const preview = player.preview
        if (
          player.isPlaying ||
          recorder.isRecording ||
          sequencerStore.patch !== patch ||
          preview?.request !== current.request
        ) {
          stop()
          return
        }
        // A stalled ticker can move the end after the preview began.
        const remaining = preview.end - performance.now()
        if (remaining > 0)
          timer.current = setTimeout(advance, Math.ceil(remaining))
        else if (position + 1 < steps.length) sound(position + 1)
        else setPlaying(false)
      }
      timer.current = setTimeout(
        advance,
        current.msPerBeat * current.lengthBeats,
      )
    }
    if (from < steps.length) sound(from)
  }
  return { playing, play, stop }
}
